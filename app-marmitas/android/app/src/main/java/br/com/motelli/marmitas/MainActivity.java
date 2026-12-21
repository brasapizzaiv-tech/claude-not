package br.com.motelli.marmitas;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        foraDasBarras();
        botaoVoltar();
    }

    // Do Android 15 em diante a tela do app vai por baixo do relógio, dos botões
    // de baixo e do teclado. Aqui a página ganha essa margem, em qualquer versão
    // do navegador do celular. Antes do 15 o próprio Android já faz isso.
    private void foraDasBarras() {
        if (Build.VERSION.SDK_INT < 35) return;
        View tela = findViewById(android.R.id.content);
        tela.setBackgroundColor(Color.parseColor("#FFF8EF"));
        WindowInsetsControllerCompat barras = WindowCompat.getInsetsController(getWindow(), tela);
        barras.setAppearanceLightStatusBars(true);
        barras.setAppearanceLightNavigationBars(true);
        ViewCompat.setOnApplyWindowInsetsListener(tela, (v, insets) -> {
            Insets i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(tela);
    }

    // O "voltar" do celular pergunta primeiro à página (motelliVoltar, em
    // public/marmitas-pesquisa.js do site); se ela não tem para onde voltar, o
    // app vai para trás, sem perder a tela.
    private void botaoVoltar() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView pagina = getBridge() == null ? null : getBridge().getWebView();
                if (pagina == null) {
                    moveTaskToBack(true);
                    return;
                }
                pagina.evaluateJavascript("!!(window.motelliVoltar && window.motelliVoltar())", (resposta) -> {
                    if ("true".equals(resposta)) return;
                    if (pagina.canGoBack()) pagina.goBack();
                    else moveTaskToBack(true);
                });
            }
        });
    }
}
