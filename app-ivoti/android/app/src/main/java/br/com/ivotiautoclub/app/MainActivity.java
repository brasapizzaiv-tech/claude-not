package br.com.ivotiautoclub.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        foraDasBarras();
        corDasBarras(getResources().getConfiguration());
        botaoVoltar();
    }

    @Override
    public void onConfigurationChanged(Configuration nova) {
        super.onConfigurationChanged(nova);
        corDasBarras(nova);
    }

    // As barras de cima e de baixo seguem o tema do celular, com as mesmas cores
    // do cabeçalho do site (branco no claro, grafite no escuro).
    private void corDasBarras(Configuration c) {
        boolean escuro = (c.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int cor = Color.parseColor(escuro ? "#18181b" : "#ffffff");
        View tela = findViewById(android.R.id.content);
        tela.setBackgroundColor(cor);
        WindowInsetsControllerCompat barras = WindowCompat.getInsetsController(getWindow(), tela);
        barras.setAppearanceLightStatusBars(!escuro);
        // Antes do Android 15 quem pinta a barra é a janela. A de baixo só aceita
        // ícone escuro do Android 8 em diante; antes disso fica como veio.
        if (Build.VERSION.SDK_INT < 35) getWindow().setStatusBarColor(cor);
        if (Build.VERSION.SDK_INT >= 26) {
            barras.setAppearanceLightNavigationBars(!escuro);
            if (Build.VERSION.SDK_INT < 35) getWindow().setNavigationBarColor(cor);
        }
    }

    // Do Android 15 em diante a tela do app vai por baixo do relógio, dos botões
    // de baixo e do teclado. Aqui a página ganha essa margem. Antes do 15 o
    // próprio Android já faz isso.
    private void foraDasBarras() {
        if (Build.VERSION.SDK_INT < 35) return;
        View tela = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(tela, (v, insets) -> {
            Insets i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(tela);
    }

    // O "voltar" do celular volta uma tela; na primeira, o app vai para trás.
    private void botaoVoltar() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView pagina = getBridge() == null ? null : getBridge().getWebView();
                if (pagina != null && pagina.canGoBack()) pagina.goBack();
                else moveTaskToBack(true);
            }
        });
    }
}
