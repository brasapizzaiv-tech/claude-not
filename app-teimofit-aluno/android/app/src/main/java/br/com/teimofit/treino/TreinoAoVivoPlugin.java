package br.com.teimofit.treino;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * TREINO AO VIVO (02/12/2026) — a notificação fixa do treino no Android, do
 * jeito do cronômetro do celular (pedido do Rafael):
 *
 *   Treino A · 5 de 9 exercícios
 *   32:10                       ← tempo TOTAL do treino, grande
 *   VOLTA 4  0:45   descanso 0:30
 *   ▓▓▓▓▓▓▓▓░░░░░░             [ VOLTA ]  ← botão: volta nova sem abrir o app
 *
 * A tela do treino (que vem do site) chama pela ponte do Capacitor
 * (src/lib/treino-ao-vivo.ts no plataforma-treinos):
 *
 *   mostrar({ sessaoId, nome, inicio, feitos, total, atual, fimDescanso })
 *     põe ou atualiza a notificação. `inicio` e `fimDescanso` em ms. A volta
 *     em andamento é mantida (o botão da notificação mexe nela sozinho).
 *   volta()               começa uma volta nova (marcou série, disparou descanso).
 *   encerrar()            tira a notificação (Finalizar ou jogar fora).
 *   telaAcesa({ ligada }) não deixa o celular apagar a tela sozinho.
 *
 * Os relógios são do próprio Android (Chronometer): andam com a tela
 * bloqueada sem o app acordado. Quando o descanso prescrito acaba, o plugin
 * tira ele da notificação sozinho.
 *
 * Sem a permissão de notificação (Android 13+), `mostrar` responde
 * { ok: false } e nada aparece. Registrado no MainActivity.java. Os layouts
 * são res/layout/notificacao_treino*.xml.
 */
@CapacitorPlugin(name = "TreinoAoVivo")
public class TreinoAoVivoPlugin extends Plugin {

    // Importância normal, mas muda: com "baixa", vários Android escondem a
    // notificação da tela bloqueada ("notificações silenciosas").
    private static final String CANAL = "treino_em_andamento";
    private static final int ID = 7301;

    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable fimDoDescanso = () -> {
        fimDescanso = 0;
        publicar();
    };

    /** O botão "Volta" da notificação chega aqui (só de dentro do app). */
    private final BroadcastReceiver botaoVolta = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            novaVolta();
        }
    };
    private boolean ouvindo = false;

    // O último estado, para redesenhar (volta nova, fim do descanso).
    private boolean ativo = false;
    private String sessaoId = "";
    private String nome = "Treino";
    private long inicio = 0;
    private int feitos = 0;
    private int total = 0;
    private String atual = null;
    private long fimDescanso = 0;
    private int volta = 1;
    private long voltaInicio = 0;

    private String acaoVolta() {
        return getContext().getPackageName() + ".TREINO_NOVA_VOLTA";
    }

    @Override
    public void load() {
        ContextCompat.registerReceiver(getContext(), botaoVolta, new IntentFilter(acaoVolta()), ContextCompat.RECEIVER_NOT_EXPORTED);
        ouvindo = true;
    }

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
        String sessao = call.getString("sessaoId", "");
        nome = call.getString("nome", "Treino");
        inicio = numero(call, "inicio", System.currentTimeMillis());
        feitos = (int) numero(call, "feitos", 0);
        total = (int) numero(call, "total", 0);
        Object a = call.getData().opt("atual");
        atual = (a instanceof String && !((String) a).isEmpty()) ? (String) a : null;
        long fim = numero(call, "fimDescanso", 0);
        fimDescanso = fim > System.currentTimeMillis() ? fim : 0;
        // Treino novo: volta 1, contando junto com o treino.
        if (!ativo || !sessao.equals(sessaoId)) {
            volta = 1;
            voltaInicio = inicio;
        }
        sessaoId = sessao;
        ativo = true;

        relogio.removeCallbacks(fimDoDescanso);
        if (fimDescanso > 0) relogio.postDelayed(fimDoDescanso, fimDescanso - System.currentTimeMillis());

        boolean ok = publicar();
        JSObject r = new JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void volta(PluginCall call) {
        novaVolta();
        call.resolve();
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
        if (ouvindo) {
            try {
                getContext().unregisterReceiver(botaoVolta);
            } catch (IllegalArgumentException jaSaiu) {
                // nada
            }
            ouvindo = false;
        }
    }

    private void novaVolta() {
        if (!ativo) return;
        volta += 1;
        voltaInicio = System.currentTimeMillis();
        publicar();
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
        // Aparece na tela bloqueada, sem som nem vibração a cada atualização.
        NotificationChannel canal = new NotificationChannel(CANAL, "Treino em andamento", NotificationManager.IMPORTANCE_DEFAULT);
        canal.setSound(null, null);
        canal.enableVibration(false);
        canal.setDescription("O treino que está rolando: tempo total, a volta, os exercícios feitos e o descanso.");
        canal.setShowBadge(false);
        canal.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(canal);
    }

    /** Recurso pelo nome: o R do app muda de pacote conforme o APP_ID. */
    private int recurso(String nome, String tipo) {
        Context ctx = getContext();
        return ctx.getResources().getIdentifier(nome, tipo, ctx.getPackageName());
    }

    /** Relógio do Android: a base é o "tempo desde que ligou", não a hora. */
    private static long base(long horaEmMs) {
        return SystemClock.elapsedRealtime() - (System.currentTimeMillis() - horaEmMs);
    }

    private RemoteViews tela(String layout, boolean grande, String titulo) {
        Context ctx = getContext();
        RemoteViews v = new RemoteViews(ctx.getPackageName(), recurso(layout, "layout"));
        v.setTextViewText(recurso("titulo", "id"), titulo);
        v.setChronometer(recurso("total", "id"), base(inicio), null, true);
        v.setTextViewText(recurso("volta_rotulo", "id"), "VOLTA " + volta);
        v.setChronometer(recurso("volta", "id"), base(voltaInicio), null, true);
        if (grande) {
            boolean descansando = fimDescanso > System.currentTimeMillis();
            int rotulo = recurso("descanso_rotulo", "id");
            int descanso = recurso("descanso", "id");
            v.setViewVisibility(rotulo, descansando ? View.VISIBLE : View.GONE);
            v.setViewVisibility(descanso, descansando ? View.VISIBLE : View.GONE);
            if (descansando) {
                v.setChronometer(descanso, base(fimDescanso), null, true);
                v.setChronometerCountDown(descanso, true);
            }
            v.setProgressBar(recurso("barra", "id"), Math.max(total, 1), Math.min(feitos, Math.max(total, 1)), false);
        }
        return v;
    }

    private boolean publicar() {
        if (!ativo) return false;
        Context ctx = getContext();
        criarCanal(ctx);

        // O ícone pequeno da marca (posto pelo patch-android.mjs); sem ele, o do app.
        int icone = recurso("ic_stat_notificacao", "drawable");
        if (icone == 0) icone = ctx.getApplicationInfo().icon;

        String titulo = nome + " · " + feitos + " de " + total + " exercícios";
        String linha;
        if (atual != null) linha = "Agora: " + atual;
        else if (total > 0 && feitos >= total) linha = "Tudo feito! Toque para finalizar";
        else linha = "Treino em andamento";

        Intent abrir = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent toque = null;
        if (abrir != null) {
            abrir.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            toque = PendingIntent.getActivity(ctx, ID, abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }
        Intent pedirVolta = new Intent(acaoVolta()).setPackage(ctx.getPackageName());
        PendingIntent botao = PendingIntent.getBroadcast(ctx, ID + 1, pedirVolta, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder n = new NotificationCompat.Builder(ctx, CANAL)
            .setSmallIcon(icone)
            .setColor(0xFFBEF264)
            // Texto simples para quem não mostra o desenho (relógio, Android Auto).
            .setContentTitle(titulo)
            .setContentText(linha)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(tela("notificacao_treino_pequena", false, titulo))
            .setCustomBigContentView(tela("notificacao_treino", true, titulo))
            .addAction(new NotificationCompat.Action(0, "Volta", botao))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        if (toque != null) n.setContentIntent(toque);

        try {
            NotificationManagerCompat.from(ctx).notify(ID, n.build());
            return true;
        } catch (SecurityException semPermissao) {
            return false;
        }
    }
}
