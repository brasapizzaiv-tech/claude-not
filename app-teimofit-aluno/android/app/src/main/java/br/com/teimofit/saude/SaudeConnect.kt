package br.com.teimofit.saude

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import java.time.Instant
import java.time.ZoneId
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * O Health Connect em si (a biblioteca androidx.health.connect). Só é
 * carregado no Android 9 ou mais novo — o SaudePlugin confere antes.
 * Ver o SaudePlugin.kt pro que cada chamada devolve.
 */
object SaudeConnect {
    const val PACOTE = "com.google.android.apps.healthdata"

    enum class Situacao { PRONTO, INSTALAR, SEM_SUPORTE }

    private val GRAVAR = HealthPermission.getWritePermission(ExerciseSessionRecord::class)
    private val LER_TREINOS = HealthPermission.getReadPermission(ExerciseSessionRecord::class)
    private val LER_BATIMENTOS = HealthPermission.getReadPermission(HeartRateRecord::class)
    private val LER_CALORIAS = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)

    /** O que o app pede — o mesmo que está no AndroidManifest.xml. */
    val PERMISSOES = setOf(GRAVAR, LER_TREINOS, LER_BATIMENTOS, LER_CALORIAS)

    fun situacao(context: Context): Situacao =
        when (HealthConnectClient.getSdkStatus(context, PACOTE)) {
            HealthConnectClient.SDK_AVAILABLE -> Situacao.PRONTO
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> Situacao.INSTALAR
            else -> Situacao.SEM_SUPORTE
        }

    private fun cliente(context: Context) = HealthConnectClient.getOrCreate(context, PACOTE)

    suspend fun podeGravar(context: Context): Boolean =
        cliente(context).permissionController.getGrantedPermissions().contains(GRAVAR)

    fun pedidoDePermissao(context: Context): Intent =
        PermissionController.createRequestPermissionResultContract(PACOTE).createIntent(context, PERMISSOES)

    fun telaDoHealthConnect(context: Context): Intent =
        Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS).apply {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) setPackage(PACOTE)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

    suspend fun salvarTreino(context: Context, sessaoId: String, nome: String, inicioMs: Long, fimMs: Long): JSObject {
        val hc = cliente(context)
        val liberadas = hc.permissionController.getGrantedPermissions()
        val inicio = Instant.ofEpochMilli(inicioMs)
        var fim = Instant.ofEpochMilli(fimMs)
        if (!fim.isAfter(inicio)) fim = inicio.plusSeconds(60)
        val periodo = TimeRangeFilter.between(inicio, fim)
        val r = JSObject().put("ok", true).put("gravado", false)

        // 1) Os números do relógio no período (cada um só com a sua permissão:
        //    o Health Connect recusa a conta inteira se faltar uma).
        suspend fun <T : Any> somar(permissao: String, metrica: AggregateMetric<T>): T? {
            if (permissao !in liberadas) return null
            return runCatching { hc.aggregate(AggregateRequest(setOf(metrica), periodo))[metrica] }.getOrNull()
        }
        somar(LER_BATIMENTOS, HeartRateRecord.BPM_AVG)?.let { r.put("frequenciaMedia", it.toInt()) }
        somar(LER_BATIMENTOS, HeartRateRecord.BPM_MAX)?.let { r.put("frequenciaMaxima", it.toInt()) }
        somar(LER_CALORIAS, ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)?.inKilocalories
            ?.takeIf { it >= 1.0 }
            ?.let { r.put("calorias", it.roundToInt()) }

        // 2) Um treino de OUTRO app (o relógio) que cruza com este horário em
        //    pelo menos metade do treino: não grava outro por cima.
        if (LER_TREINOS in liberadas) {
            val treinos = runCatching {
                hc.readRecords(
                    ReadRecordsRequest(ExerciseSessionRecord::class, periodo, emptySet(), true, 50, null),
                ).records
            }.getOrDefault(emptyList())
            val duracao = fim.toEpochMilli() - inicio.toEpochMilli()
            val doRelogio = treinos.any { t ->
                if (t.metadata.dataOrigin.packageName == context.packageName) return@any false
                val cruza = min(t.endTime.toEpochMilli(), fim.toEpochMilli()) -
                    max(t.startTime.toEpochMilli(), inicio.toEpochMilli())
                cruza >= duracao / 2
            }
            if (doRelogio) return r.put("jaTinha", "relogio")
        }

        // 3) O treino. Com o id da sessão: se for gravado de novo, o Health
        //    Connect troca o que já estava em vez de duplicar.
        if (GRAVAR !in liberadas) return r.put("ok", false).put("motivo", "sem-permissao")
        val zona = ZoneId.systemDefault().rules
        val treino = ExerciseSessionRecord(
            startTime = inicio,
            startZoneOffset = zona.getOffset(inicio),
            endTime = fim,
            endZoneOffset = zona.getOffset(fim),
            metadata = Metadata.activelyRecorded(
                device = Device(type = Device.TYPE_PHONE, manufacturer = Build.MANUFACTURER, model = Build.MODEL),
                clientRecordId = "teimofit-$sessaoId",
            ),
            exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
            title = nome,
            notes = "TeimoFit",
        )
        hc.insertRecords(listOf(treino))
        return r.put("gravado", true)
    }
}
