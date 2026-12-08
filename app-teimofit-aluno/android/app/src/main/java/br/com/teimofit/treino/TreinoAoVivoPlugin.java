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
 * TREINO AO VIVO (02/12/2026) — a notificação fixa do treino no Android.
 * Pedido do Rafael (03/12/2026): em cima e grande a VOLTA, contando para trás
 * o descanso programado do exercício; embaixo o tempo total:
 *
 *   Treino A · 5 de 9 exercícios
 *   DESCANSO · DEPOIS SÉRIE 2 DE 3
 *   0:45                        ← o descanso, para trás (grande)
 *   TOTAL 32:10
 *   ▓▓▓▓▓▓▓▓░░░░░░             [ DESCANSO ]  ← botão: volta nova sem abrir o app
 *
 * Acabou o descanso: "HORA DA PRÓXIMA SÉRIE" e o tempo passado dele.
 * Exercício sem descanso programado: a volta conta para a frente.
 *
 * A tela do treino (que vem do site) chama pela ponte do Capacitor
 * (src/lib/treino-ao-vivo.ts no plataforma-treinos):
 *
 *   mostrar({ sessaoId, nome, inicio, feitos, total, atual, descansoSeg })
 *     põe ou atualiza a notificação. `inicio` em ms; descansoSeg = descanso
 *     programado do exercício da vez. A volta em andamento é mantida (o botão
 *     da notificação mexe nela sozinho). O fimDescanso do site antigo é ignorado.
 *   volta({ descansoSeg }) começa uma volta nova (marcou série, disparou o
 *     descanso): o descanso conta para trás. Sem descansoSeg, o da vez.
 *   encerrar()            tira a notificação (Finalizar ou jogar fora).
 *   telaAcesa({ ligada }) não deixa o celular apagar a tela sozinho.
 *
 * Os relógios são do próprio Android (Chronometer): andam com a tela
 * bloqueada sem o app acordado. Quando o descanso acaba, o próprio plugin
 * redesenha a notificação ("hora da próxima série").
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
    private final Runnable fimDoDescanso = this::publicar;

    /** O botão "Descanso" (era "Volta") da notificação chega aqui (só de dentro do app). */
    private final BroadcastReceiver botaoVolta = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            novaVolta(0);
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
    /** Descanso programado do exercício da vez (segundos; 0 = nenhum). */
    private long descansoSeg = 0;
    private int volta = 1;
    private long voltaInicio = 0;
    /** A série da vez e quantas são (0 = não sabe). Desde 08/12/2026 o
     *  rótulo diz "SÉRIE 2 DE 3", não "VOLTA 2" (o aluno conta séries). */
    private int serie = 0;
    private int series = 0;
    /** Quando o descanso desta volta acaba (ms; 0 = volta sem descanso). */
    private long fimDescanso = 0;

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
        descansoSeg = Math.max(0, numero(call, "descansoSeg", 0));
        serie = (int) Math.max(0, numero(call, "serie", 0));
        series = (int) Math.max(0, numero(call, "series", 0));
        // Treino novo: volta 1, contando junto com o treino, sem descanso.
        if (!ativo || !sessao.equals(sessaoId)) {
            volta = 1;
            voltaInicio = inicio;
            fimDescanso = 0;
            relogio.removeCallbacks(fimDoDescanso);
        }
        sessaoId = sessao;
        ativo = true;

        boolean ok = publicar();
        JSObject r = new JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void volta(PluginCall call) {
        novaVolta(numero(call, "descansoSeg", 0));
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

    /** Volta nova: o descanso (o pedido, ou o do exercício da vez) conta para trás. */
    private void novaVolta(long segundos) {
        if (!ativo) return;
        long agora = System.currentTimeMillis();
        long seg = segundos > 0 ? segundos : descansoSeg;
        volta += 1;
        voltaInicio = agora;
        fimDescanso = seg > 0 ? agora + seg * 1000 : 0;
        relogio.removeCallbacks(fimDoDescanso);
        if (fimDescanso > 0) relogio.postDelayed(fimDoDescanso, fimDescanso - agora + 300);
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
        long agora = System.currentTimeMillis();
        boolean descansando = fimDescanso > agora;
        String rotulo;
        int relogioVolta = recurso("volta", "id");
        String daSerie = serie <= 0 ? null : (series > 0 ? "SÉRIE " + serie + " DE " + series : "SÉRIE " + serie);
        if (descansando) {
            rotulo = daSerie == null ? "DESCANSO" : "DESCANSO · DEPOIS " + daSerie;
            v.setChronometer(relogioVolta, base(fimDescanso), null, true);
            v.setChronometerCountDown(relogioVolta, true);
        } else if (fimDescanso > 0) {
            rotulo = daSerie == null ? "HORA DA PRÓXIMA SÉRIE" : "HORA DA " + daSerie;
            v.setChronometer(relogioVolta, base(fimDescanso), null, true);
            v.setChronometerCountDown(relogioVolta, false);
        } else {
            rotulo = daSerie == null ? "TEMPO DA SÉRIE" : daSerie;
            v.setChronometer(relogioVolta, base(voltaInicio), null, true);
            v.setChronometerCountDown(relogioVolta, false);
        }
        v.setTextViewText(recurso("volta_rotulo", "id"), grande ? rotulo : rotulo + " · " + feitos + "/" + total);
        v.setChronometer(recurso("total", "id"), base(inicio), null, true);
        if (grande) {
            v.setTextViewText(recurso("titulo", "id"), titulo);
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
            .addAction(new NotificationCompat.Action(0, "Descanso", botao))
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
