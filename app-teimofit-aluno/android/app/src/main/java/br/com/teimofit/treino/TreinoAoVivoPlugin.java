package br.com.teimofit.treino;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * TREINO AO VIVO (02/12/2026) — a notificação fixa do treino no Android.
 *
 * A tela do treino (que vem do site) chama pela ponte do Capacitor
 * (src/lib/treino-ao-vivo.ts no plataforma-treinos):
 *
 *   mostrar({ sessaoId, nome, inicio, feitos, total, atual, fimDescanso })
 *     põe ou atualiza a notificação fixa: "Treino A · 5 de 9 exercícios",
 *     o exercício da vez, a barra e o relógio do treino (ou o descanso
 *     contando para trás). `inicio` e `fimDescanso` em milissegundos.
 *   encerrar()            tira a notificação (Finalizar ou jogar fora).
 *   telaAcesa({ ligada }) não deixa o celular apagar a tela sozinho.
 *
 * Os relógios são do próprio Android (cronômetro da notificação): andam com
 * a tela bloqueada sem o app acordado. Quando o descanso acaba, o próprio
 * plugin volta a notificação para o relógio do treino.
 *
 * Sem a permissão de notificação (Android 13+), `mostrar` responde
 * { ok: false } e nada aparece. Registrado no MainActivity.java.
 */
@CapacitorPlugin(name = "TreinoAoVivo")
public class TreinoAoVivoPlugin extends Plugin {

    private static final String CANAL = "treino_ao_vivo";
    private static final int ID = 7301;

    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable fimDoDescanso = () -> {
        fimDescanso = 0;
        publicar();
    };

    // O último estado, para redesenhar quando o descanso acaba.
    private boolean ativo = false;
    private String nome = "Treino";
    private long inicio = 0;
    private int feitos = 0;
    private int total = 0;
    private String atual = null;
    private long fimDescanso = 0;

    /** Número que vem do JavaScript: o JSON traz Integer, Long ou Double. */
    private static long numero(PluginCall call, String chave, long padrao) {
        Object v = call.getData().opt(chave);
        if (v instanceof Number) return ((Number) v).longValue();
        return padrao;
    }

    @PluginMethod
    public void mostrar(PluginCall call) {
        Context ctx = getContext();
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("motivo", "sem-permissao");
            call.resolve(r);
            return;
        }
        nome = call.getString("nome", "Treino");
        inicio = numero(call, "inicio", System.currentTimeMillis());
        feitos = (int) numero(call, "feitos", 0);
        total = (int) numero(call, "total", 0);
        String a = call.getData().optString("atual", "");
        atual = (a == null || a.isEmpty() || JSONObject.NULL.equals(call.getData().opt("atual"))) ? null : a;
        long fim = numero(call, "fimDescanso", 0);
        fimDescanso = fim > System.currentTimeMillis() ? fim : 0;
        ativo = true;

        relogio.removeCallbacks(fimDoDescanso);
        if (fimDescanso > 0) relogio.postDelayed(fimDoDescanso, fimDescanso - System.currentTimeMillis());

        boolean ok = publicar();
        JSObject r = new JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void encerrar(PluginCall call) {
        tirar();
        call.resolve();
    }

    @PluginMethod
    public void telaAcesa(PluginCall call) {
        final boolean ligada = call.getBoolean("ligada", true);
        final Activity atividade = getActivity();
        if (atividade == null) {
            call.resolve();
            return;
        }
        atividade.runOnUiThread(() -> {
            if (ligada) atividade.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else atividade.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** App fechado de vez: a notificação não pode ficar para trás. */
    @Override
    protected void handleOnDestroy() {
        tirar();
    }

    private void tirar() {
        ativo = false;
        relogio.removeCallbacks(fimDoDescanso);
        NotificationManagerCompat.from(getContext()).cancel(ID);
    }

    private void criarCanal(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CANAL) != null) return;
        // Baixa: aparece fixa, sem som nem vibração a cada exercício marcado.
        NotificationChannel canal = new NotificationChannel(CANAL, "Treino em andamento", NotificationManager.IMPORTANCE_LOW);
        canal.setDescription("O treino que está rolando: tempo, exercícios feitos e o descanso.");
        canal.setShowBadge(false);
        canal.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(canal);
    }

    private boolean publicar() {
        if (!ativo) return false;
        Context ctx = getContext();
        criarCanal(ctx);

        // O ícone pequeno da marca (posto pelo patch-android.mjs); sem ele, o do app.
        int icone = ctx.getResources().getIdentifier("ic_stat_notificacao", "drawable", ctx.getPackageName());
        if (icone == 0) icone = ctx.getApplicationInfo().icon;

        boolean descansando = fimDescanso > System.currentTimeMillis();
        String titulo = nome + " · " + feitos + " de " + total + " exercícios";
        String texto;
        if (descansando) texto = atual != null ? "Descansando · depois: " + atual : "Descansando";
        else if (atual != null) texto = "Agora: " + atual;
        else if (total > 0 && feitos >= total) texto = "Tudo feito! Toque para finalizar";
        else texto = "Treino em andamento";

        Intent abrir = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent toque = null;
        if (abrir != null) {
            abrir.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            toque = PendingIntent.getActivity(ctx, ID, abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }

        NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, CANAL)
            .setSmallIcon(icone)
            .setColor(0xFFBEF264)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setSubText(descansando ? "descanso" : "tempo de treino")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setWhen(descansando ? fimDescanso : inicio)
            .setChronometerCountDown(descansando)
            .setProgress(Math.max(total, 1), Math.min(feitos, Math.max(total, 1)), false)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        if (toque != null) n.setContentIntent(toque);

        try {
            NotificationManagerCompat.from(ctx).notify(ID, n.build());
            return true;
        } catch (SecurityException semPermissao) {
            return false;
        }
    }
}
