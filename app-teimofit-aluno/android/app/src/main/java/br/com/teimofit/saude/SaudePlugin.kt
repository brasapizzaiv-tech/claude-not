package br.com.teimofit.saude

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * SAÚDE (03/12/2026) — o treino do TeimoFit no Health Connect do Android.
 *
 * Pedido do Rafael: aproveitar o que o relógio grava. Quando o aluno toca em
 * Finalizar, o treino entra no Health Connect como "Musculação" (início, fim
 * e duração) — dali o Samsung Health, o Fitbit, o Google Fit e outros veem —
 * e a tela do treino concluído mostra os batimentos e as calorias que o
 * relógio gravou naquele período.
 *
 * A tela do treino (que vem do site) chama pela ponte do Capacitor —
 * src/lib/saude.ts no plataforma-treinos. Os mesmos nomes do iPhone
 * (SaudePlugin.swift):
 *
 *   estado()        { disponivel, ligado, motivo? } — não pergunta nada.
 *                   motivo "instalar": Android 9 a 13 sem o app Health Connect.
 *   ligar()         a tela de permissões do Health Connect (só quando o aluno
 *                   toca no botão, com a explicação antes). Sem o Health
 *                   Connect instalado, abre a Play nele. { ok } = pode gravar.
 *   salvarTreino({ sessaoId, nome, inicio, fim })   (inicio/fim em ms)
 *                   { ok, gravado, jaTinha?, frequenciaMedia?, frequenciaMaxima?, calorias? }
 *                   Treino do relógio no mesmo horário: não grava outro por
 *                   cima (jaTinha "relogio"). O mesmo treino do TeimoFit
 *                   nunca entra duas vezes (o id da sessão vai junto).
 *   abrir()         abre o Health Connect.
 *
 * O Health Connect exige Android 9 ou mais novo; o app vai até o Android 7:
 * abaixo do 9 tudo responde "sem-suporte" sem tocar na biblioteca (por isso
 * ela mora em SaudeConnect.kt, só carregada no Android 9+).
 *
 * Registrado no MainActivity.java. As permissões, a consulta do pacote e a
 * tela "por que o app pede isso" (SaudePrivacidadeActivity) estão no
 * AndroidManifest.xml.
 */
@CapacitorPlugin(name = "Saude")
class SaudePlugin : Plugin() {

    private val escopo = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private fun suportado() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P

    override fun handleOnDestroy() {
        escopo.cancel()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun estado(call: PluginCall) {
        if (!suportado()) {
            call.resolve(JSObject().put("disponivel", false).put("ligado", false).put("motivo", "sem-suporte"))
            return
        }
        when (SaudeConnect.situacao(context)) {
            SaudeConnect.Situacao.PRONTO -> escopo.launch {
                val ligado = runCatching { SaudeConnect.podeGravar(context) }.getOrDefault(false)
                call.resolve(JSObject().put("disponivel", true).put("ligado", ligado))
            }
            // Android 9 a 13 sem o app Health Connect: dá pra instalar.
            SaudeConnect.Situacao.INSTALAR ->
                call.resolve(JSObject().put("disponivel", true).put("ligado", false).put("motivo", "instalar"))
            SaudeConnect.Situacao.SEM_SUPORTE ->
                call.resolve(JSObject().put("disponivel", false).put("ligado", false).put("motivo", "sem-suporte"))
        }
    }

    @PluginMethod
    fun ligar(call: PluginCall) {
        if (!suportado()) {
            call.resolve(JSObject().put("ok", false).put("motivo", "sem-suporte"))
            return
        }
        when (SaudeConnect.situacao(context)) {
            SaudeConnect.Situacao.SEM_SUPORTE ->
                call.resolve(JSObject().put("ok", false).put("motivo", "sem-suporte"))
            SaudeConnect.Situacao.INSTALAR -> {
                abrirNaPlay()
                call.resolve(JSObject().put("ok", false).put("motivo", "instalar"))
            }
            SaudeConnect.Situacao.PRONTO -> {
                val intent = SaudeConnect.pedidoDePermissao(context)
                startActivityForResult(call, intent, "aoVoltarDaPermissao")
            }
        }
    }

    @ActivityCallback
    private fun aoVoltarDaPermissao(call: PluginCall?, resultado: ActivityResult) {
        if (call == null) return
        // O que o aluno marcou na tela do Health Connect: confere direto na
        // fonte (a resposta da tela não diz o que já estava liberado antes).
        escopo.launch {
            val ok = runCatching { SaudeConnect.podeGravar(context) }.getOrDefault(false)
            call.resolve(JSObject().put("ok", ok))
        }
    }

    @PluginMethod
    fun salvarTreino(call: PluginCall) {
        if (!suportado() || SaudeConnect.situacao(context) != SaudeConnect.Situacao.PRONTO) {
            call.resolve(JSObject().put("ok", false).put("motivo", "sem-suporte"))
            return
        }
        val sessaoId = call.getString("sessaoId")
        // Milissegundos chegam como Long (o getDouble do Capacitor não lê Long).
        val inicio = call.data.optLong("inicio", 0L)
        val fim = call.data.optLong("fim", 0L)
        if (sessaoId.isNullOrEmpty() || inicio <= 0L || fim <= 0L) {
            call.reject("faltou sessaoId, inicio ou fim")
            return
        }
        val nome = call.getString("nome") ?: "Treino"
        escopo.launch {
            val r = try {
                SaudeConnect.salvarTreino(context, sessaoId, nome, inicio, fim)
            } catch (e: Exception) {
                JSObject().put("ok", false).put("motivo", "erro").put("mensagem", e.message ?: e.toString())
            }
            call.resolve(r)
        }
    }

    @PluginMethod
    fun abrir(call: PluginCall) {
        if (!suportado()) {
            call.resolve(JSObject().put("ok", false))
            return
        }
        val ok = try {
            activity.startActivity(SaudeConnect.telaDoHealthConnect(context))
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
        call.resolve(JSObject().put("ok", ok))
    }

    private fun abrirNaPlay() {
        val pacote = SaudeConnect.PACOTE
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setPackage("com.android.vending")
            data = Uri.parse("market://details?id=$pacote&url=healthconnect%3A%2F%2Fonboarding")
            putExtra("overlay", true)
            putExtra("callerId", context.packageName)
        }
        try {
            activity.startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            activity.startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pacote")),
            )
        }
    }
}
