package br.com.vtmstore.entregas;

import android.os.Bundle;
import br.com.teimofit.saude.SaudePlugin;
import br.com.teimofit.treino.TreinoAoVivoPlugin;
import com.getcapacitor.BridgeActivity;

// O patch-android.mjs move esta classe para o pacote do APP_ID no build.
// Plugins que moram no próprio app (não vêm do npm) são registrados aqui,
// antes do super.onCreate: o Treino ao vivo (notificação fixa + tela acesa)
// e o Saúde (o treino no Health Connect, os batimentos do relógio).
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TreinoAoVivoPlugin.class);
        registerPlugin(SaudePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
