package br.com.teimofit.saude

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/**
 * "Por que o TeimoFit pede isso?" — o Health Connect EXIGE esta tela: sem
 * ela a pergunta de permissão nem aparece. É aberta pelo próprio Health
 * Connect (o link da política de privacidade na tela de permissões, e em
 * Configurações > Health Connect > TeimoFit). Abre a política de privacidade
 * do TeimoFit no navegador, que explica os dados de saúde, e fecha.
 *
 * Declarada no AndroidManifest.xml com as duas entradas: a do Android 13 ou
 * mais antigo (ACTION_SHOW_PERMISSIONS_RATIONALE) e a do Android 14 em
 * diante (VIEW_PERMISSION_USAGE + HEALTH_PERMISSIONS).
 */
class SaudePrivacidadeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(POLITICA)))
        } catch (e: ActivityNotFoundException) {
            // Celular sem navegador: não tem o que mostrar.
        }
        finish()
    }

    companion object {
        const val POLITICA = "https://teimofit.com.br/privacidade#saude"
    }
}
