import Foundation
import UIKit
import Capacitor
import HealthKit
import WatchConnectivity
#if canImport(ActivityKit)
import ActivityKit
#endif

// TREINO AO VIVO (02/12/2026)
//
// A tela do treino (que vem do site) chama este plugin pela ponte do
// Capacitor — src/lib/treino-ao-vivo.ts no plataforma-treinos:
//
//   mostrar({ sessaoId, nome, inicio, feitos, total, atual, descansoSeg, serie, series })
//     liga a Live Activity do treino (tela bloqueada + Dynamic Island) ou
//     atualiza a que já está ligada, e manda o treino ao app do relógio.
//     `inicio` em milissegundos; descansoSeg = descanso programado da série
//     da vez. A volta em andamento é mantida (ela é do iPhone: os botões da
//     tela bloqueada e do relógio mexem nela sem passar pelo site).
//   volta({ descansoSeg })  começa uma volta nova (marcou série, disparou o
//     descanso): o descanso conta para trás. Sem descansoSeg, o da vez.
//   encerrar()            desliga (Finalizar ou jogar fora). Com o relógio,
//     espera ele fechar a sessão de treino e gravar no Saúde (até 6 s) antes
//     de responder — o SaudePlugin do iPhone grava depois e não duplica.
//   telaAcesa({ ligada }) não deixa o iPhone apagar a tela sozinho no treino.
//
// Os relógios (total e volta) andam sozinhos na tela bloqueada: o iPhone
// conta a partir das datas, sem o app acordado.
// iPhone antes do iOS 18: a Live Activity não aparece (o relógio sim).
// O botão "Volta" na tela bloqueada é do iOS 17 em diante.
//
// O APP DO RELÓGIO (03/12/2026, ios/App/Relogio): recebe o treino pelo
// WatchConnectivity (RelogioPonte, abaixo), é aberto pelo iPhone no começo
// do treino (startWatchApp, que precisa do HealthKit do app — o Saúde) e
// manda de volta o botão "Descanso".
//
// O RELÓGIO ANDA SOZINHO (16/12/2026): vão junto a `lista` (tudo que falta
// do treino) e as `aplicadas` (os toques do relógio que a tela já contou).
// Com o iPhone bloqueado a tela do treino dorme: os toques ficam guardados
// (`pendentes`, que sobrevivem ao app fechado) e a tela bloqueada já muda
// com o que o relógio diz.
//
// Registrado em MainViewController.swift; entra no projeto pelo
// scripts/treino-ao-vivo-ios.rb.
@objc(TreinoAoVivoPlugin)
public class TreinoAoVivoPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TreinoAoVivoPlugin"
    public let jsName = "TreinoAoVivo"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "mostrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "volta", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "encerrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "telaAcesa", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pendentes", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        RelogioPonte.shared.ligar()
        // "Próxima série" / "Terminar esteira" no relógio: avisa a tela do
        // treino (se ela estiver dormindo, o aviso espera e também fica na
        // lista de pendentes).
        RelogioPonte.shared.aoReceberAcao = { [weak self] acao in
            self?.notifyListeners("acaoDoRelogio", data: acao, retainUntilConsumed: true)
        }
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            // Volta nova pelo botão da tela bloqueada: o relógio fica sabendo.
            TreinoAoVivo.depoisDaVolta = { volta, inicio, fim in
                RelogioPonte.shared.definirVolta(volta: volta, inicio: inicio, fim: fim)
            }
        }
        #endif
    }

    /// Número que vem do JavaScript (o JSON pode trazer inteiro ou decimal).
    private func numero(_ call: CAPPluginCall, _ chave: String) -> Double? {
        return (call.options[chave] as? NSNumber)?.doubleValue
    }

    @objc func telaAcesa(_ call: CAPPluginCall) {
        let ligada = call.getBool("ligada") ?? true
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = ligada
            call.resolve()
        }
    }

    @objc func mostrar(_ call: CAPPluginCall) {
        guard let sessaoId = call.getString("sessaoId"), !sessaoId.isEmpty else {
            call.reject("faltou o sessaoId")
            return
        }
        let nome = call.getString("nome") ?? "Treino"
        let inicio = Date(timeIntervalSince1970: (numero(call, "inicio") ?? Date().timeIntervalSince1970 * 1000) / 1000)
        let atual = call.getString("atual")
        let descanso = numero(call, "descansoSeg").map { Int($0) }
        let serie = numero(call, "serie").map { Int($0) }
        let series = numero(call, "series").map { Int($0) }
        let feitos = Int(numero(call, "feitos") ?? 0)
        let total = Int(numero(call, "total") ?? 0)
        let atualLimpo = (atual?.isEmpty ?? true) ? nil : atual
        let serieLimpa = (series ?? 0) > 0 ? serie : nil
        let seriesLimpa = (series ?? 0) > 0 ? series : nil
        let descansoLimpo = (descanso ?? 0) > 0 ? descanso : nil

        // O relógio recebe sempre (não depende da Live Activity).
        RelogioPonte.shared.mostrar(
            sessaoId: sessaoId, nome: nome, inicio: inicio, feitos: feitos, total: total,
            atual: atualLimpo, serie: serieLimpa, series: seriesLimpa, descansoSeg: descansoLimpo,
            serieTexto: call.getString("serieTexto"), proximo: call.getString("proximo"),
            exercicioId: call.getString("exercicioId"), aerobico: call.getBool("aerobico") ?? false,
            plano: call.getString("plano"), serieIndex: numero(call, "serieIndex").map { Int($0) },
            acessorio: call.getString("acessorio"), proximoAcessorio: call.getString("proximoAcessorio"),
            lista: call.getString("lista"), aplicadas: call.getString("aplicadas")
        )

        #if canImport(ActivityKit)
        // O desenho (extensão TreinoAoVivo) é do iOS 18 em diante (03/12/2026).
        guard #available(iOS 18.0, *) else {
            call.resolve(["ok": false, "motivo": "ios-antigo"])
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            // O aluno desligou "Atividades ao Vivo" nos Ajustes do app.
            call.resolve(["ok": false, "motivo": "desligado"])
            return
        }
        let estado = TreinoAtributos.ContentState(
            feitos: feitos,
            total: total,
            atual: atualLimpo,
            serie: serieLimpa,
            series: seriesLimpa,
            descansoSeg: descansoLimpo,
            volta: 1,
            voltaInicio: inicio,
            fimDescanso: nil
        )
        Task {
            do {
                try await TreinoAoVivoPlugin.aplicar(sessaoId: sessaoId, nome: nome, inicio: inicio, estado: estado)
                call.resolve(["ok": true])
            } catch {
                call.resolve(["ok": false, "motivo": error.localizedDescription])
            }
        }
        #else
        call.resolve(["ok": false, "motivo": "sem-activitykit"])
        #endif
    }

    @objc func volta(_ call: CAPPluginCall) {
        let seg = numero(call, "descansoSeg").map { Int($0) }
        RelogioPonte.shared.novaVolta(descansoSeg: seg)
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task {
                await TreinoAoVivo.novaVolta(descansoSeg: seg)
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }

    /** O que o relógio mandou e a tela ainda não pegou (e esquece). */
    @objc func pendentes(_ call: CAPPluginCall) {
        call.resolve(["acoes": RelogioPonte.shared.tirarPendentes()])
    }

    @objc func encerrar(_ call: CAPPluginCall) {
        Task {
            #if canImport(ActivityKit)
            if #available(iOS 16.2, *) {
                for atividade in Activity<TreinoAtributos>.activities {
                    await atividade.end(nil, dismissalPolicy: .immediate)
                }
            }
            #endif
            // Espera o relógio gravar o treino no Saúde (até 6 s).
            await RelogioPonte.shared.encerrar()
            call.resolve()
        }
    }

    #if canImport(ActivityKit)
    /// Atualiza a atividade deste treino ou liga uma nova. Sobra de outro
    /// treino (app fechado no meio, treino jogado fora em outro aparelho) é
    /// desligada: só existe um treino ao vivo por vez.
    @available(iOS 16.2, *)
    private static func aplicar(sessaoId: String, nome: String, inicio: Date, estado novo: TreinoAtributos.ContentState) async throws {
        var achou = false
        for atividade in Activity<TreinoAtributos>.activities {
            let viva = atividade.activityState == .active || atividade.activityState == .stale
            if !achou && viva && atividade.attributes.sessaoId == sessaoId {
                // A volta é do iPhone: o site não sabe do botão da tela bloqueada.
                var estado = novo
                estado.volta = atividade.content.state.volta
                estado.voltaInicio = atividade.content.state.voltaInicio
                estado.fimDescanso = atividade.content.state.fimDescanso
                await atividade.update(ActivityContent(state: estado, staleDate: estado.fimDescanso))
                achou = true
            } else {
                await atividade.end(nil, dismissalPolicy: .immediate)
            }
        }
        if !achou {
            // Volta 1 começa junto com o treino.
            _ = try Activity.request(
                attributes: TreinoAtributos(sessaoId: sessaoId, nome: nome, inicio: inicio),
                content: ActivityContent(state: novo, staleDate: nil),
                pushType: nil
            )
        }
    }
    #endif
}

// ----------------------------------------------------------------------
// A ponte com o app do relógio (WatchConnectivity).
//
// Guarda o treino como o relógio vê (com a volta), manda a cada mudança
// (applicationContext: o relógio recebe o último mesmo se estava fechado)
// e ouve o botão "Descanso" do relógio.
// ----------------------------------------------------------------------
final class RelogioPonte: NSObject, WCSessionDelegate {
    static let shared = RelogioPonte()

    private let fila = DispatchQueue(label: "br.com.teimofit.relogio")
    private var estado: [String: Any] = [:]
    private var descansoSeg: Int?
    private var ligado = false
    /** Avisa a tela do treino (o plugin põe aqui o notifyListeners). */
    var aoReceberAcao: (([String: Any]) -> Void)?
    /** Guardados no aparelho: o iPhone pode fechar o app com a tela apagada. */
    private var pendentes: [[String: Any]] =
        (UserDefaults.standard.array(forKey: "relogioPendentes") as? [[String: Any]]) ?? [] {
        didSet { UserDefaults.standard.set(pendentes, forKey: "relogioPendentes") }
    }

    func tirarPendentes() -> [[String: Any]] {
        fila.sync {
            let lista = pendentes
            pendentes = []
            return lista
        }
    }

    func ligar() {
        guard !ligado, WCSession.isSupported() else { return }
        ligado = true
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Tem relógio pareado com o app do TeimoFit instalado?
    private var temRelogio: Bool {
        let s = WCSession.default
        return WCSession.isSupported() && s.activationState == .activated && s.isPaired && s.isWatchAppInstalled
    }

    func mostrar(sessaoId: String, nome: String, inicio: Date, feitos: Int, total: Int,
                 atual: String?, serie: Int?, series: Int?, descansoSeg: Int?,
                 serieTexto: String?, proximo: String?, exercicioId: String?, aerobico: Bool,
                 plano: String?, serieIndex: Int?, acessorio: String?, proximoAcessorio: String?,
                 lista: String?, aplicadas: String?) {
        fila.async {
            let novo = (self.estado["sessaoId"] as? String) != sessaoId
            if novo {
                self.estado = ["volta": 1, "voltaInicio": inicio]
            }
            self.descansoSeg = descansoSeg
            self.estado["ativo"] = true
            self.estado["sessaoId"] = sessaoId
            self.estado["nome"] = nome
            self.estado["inicio"] = inicio
            self.estado["feitos"] = feitos
            self.estado["total"] = total
            self.estado["atual"] = atual ?? ""
            self.estado["serie"] = serie ?? 0
            self.estado["series"] = series ?? 0
            self.estado["descansoSeg"] = descansoSeg ?? 0
            self.estado["serieTexto"] = serieTexto ?? ""
            self.estado["proximo"] = proximo ?? ""
            self.estado["exercicioId"] = exercicioId ?? ""
            self.estado["aerobico"] = aerobico
            self.estado["plano"] = plano ?? ""
            self.estado["serieIndex"] = serieIndex ?? -1
            // O acessório do exercício ("barra neutra"), 08/12/2026.
            self.estado["acessorio"] = acessorio ?? ""
            self.estado["proximoAcessorio"] = proximoAcessorio ?? ""
            // Tudo que falta do treino e os toques já contados (nil = sai).
            self.estado["lista"] = lista
            self.estado["aplicadas"] = aplicadas
            self.enviar()
            if novo { self.abrirNoRelogio() }
        }
    }

    /// `inicio`: a hora do toque no relógio (o aviso pode chegar depois). Uma
    /// volta mais velha que a de agora não vale.
    func novaVolta(descansoSeg seg: Int?, inicio agora: Date = Date(), sessaoId: String? = nil) {
        fila.async {
            guard let aberta = self.estado["sessaoId"] as? String else { return }
            if let sessaoId, sessaoId != aberta { return }
            if let antes = self.estado["voltaInicio"] as? Date, agora <= antes { return }
            let volta = ((self.estado["volta"] as? Int) ?? 1) + 1
            let s = seg ?? self.descansoSeg ?? 0
            self.estado["volta"] = volta
            self.estado["voltaInicio"] = agora
            self.estado["fimDescanso"] = s > 0 ? agora.addingTimeInterval(TimeInterval(s)) : nil
            self.enviar()
        }
    }

    /// A volta como a Live Activity ficou (botão da tela bloqueada).
    func definirVolta(volta: Int, inicio: Date, fim: Date?) {
        fila.async {
            guard self.estado["sessaoId"] != nil else { return }
            self.estado["volta"] = volta
            self.estado["voltaInicio"] = inicio
            self.estado["fimDescanso"] = fim
            self.enviar()
        }
    }

    /// Fim do treino: o relógio fecha a sessão e grava no Saúde; espera a
    /// resposta (até 6 s). Sem relógio, volta na hora.
    func encerrar() async {
        let sessaoId: String? = fila.sync {
            let id = self.estado["sessaoId"] as? String
            self.estado = [:]
            return id
        }
        guard let sessaoId, temRelogio else { return }
        let fim: [String: Any] = ["ativo": false, "sessaoId": sessaoId]
        try? WCSession.default.updateApplicationContext(fim)
        guard WCSession.default.isReachable else { return }
        await withCheckedContinuation { (continuar: CheckedContinuation<Void, Never>) in
            var respondeu = false
            let trava = NSLock()
            func uma() {
                trava.lock(); defer { trava.unlock() }
                if respondeu { return }
                respondeu = true
                continuar.resume()
            }
            WCSession.default.sendMessage(["acao": "encerrar", "sessaoId": sessaoId], replyHandler: { _ in uma() }, errorHandler: { _ in uma() })
            DispatchQueue.global().asyncAfter(deadline: .now() + 6) { uma() }
        }
    }

    private func enviar() {
        guard temRelogio else { return }
        // Só tipos de plist: o que é nil sai do dicionário.
        var limpo = estado.compactMapValues { $0 is NSNull ? nil : $0 }
        // O relógio ignora o que chegar fora de ordem.
        limpo["envio"] = Date()
        try? WCSession.default.updateApplicationContext(limpo)
        if WCSession.default.isReachable {
            WCSession.default.sendMessage(limpo, replyHandler: nil, errorHandler: nil)
        }
    }

    /// Abre o app do relógio já com a sessão de treino (precisa do HealthKit
    /// no app do iPhone — o Saúde, 1.0.4). Sem ele, o aluno abre no relógio.
    private func abrirNoRelogio() {
        guard temRelogio, HKHealthStore.isHealthDataAvailable() else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = .traditionalStrengthTraining
        config.locationType = .indoor
        HKHealthStore().startWatchApp(with: config) { _, _ in }
    }

    // WCSessionDelegate (iPhone)
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        tratar(message)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        tratar(message)
        replyHandler(["ok": true])
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        tratar(userInfo)
    }

    /// O relógio: "descanso" recomeça a volta aqui e na tela bloqueada;
    /// "serieFeita" também (com o descanso daquela série) e avisa a tela do
    /// treino para marcar; "esteiraFeita" só avisa (o aeróbico fica feito), e
    /// "pular"/"escolher" mudam a ordem. A tela bloqueada muda na hora, com o
    /// que o relógio mandou junto (tela*).
    private func tratar(_ msg: [String: Any]) {
        let acao = msg["acao"] as? String
        let sessao = (msg["sessaoId"] as? String) ?? ""
        let comVolta = acao == "descanso" || acao == "serieFeita"
        let quando = (msg["quando"] as? Date) ?? Date()
        // 0 = esta série não tem descanso (não usa o do exercício).
        let seg = (msg["d"] as? Int) ?? 0
        if comVolta { novaVolta(descansoSeg: seg, inicio: quando, sessaoId: sessao) }
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let atual = msg["telaAtual"] as? String
            let feitos = msg["telaFeitos"] as? Int
            let serie = (msg["telaSerie"] as? Int) ?? 0
            let series = (msg["telaSeries"] as? Int) ?? 0
            let descanso = (msg["telaDescanso"] as? Int) ?? 0
            Task {
                await TreinoAoVivo.mudar(sessaoId: sessao) { e in
                    if comVolta, quando > e.voltaInicio {
                        e.volta += 1
                        e.voltaInicio = quando
                        e.fimDescanso = seg > 0 ? quando.addingTimeInterval(TimeInterval(seg)) : nil
                    }
                    if let atual, let feitos {
                        e.atual = atual.isEmpty ? nil : atual
                        e.feitos = feitos
                        e.serie = series > 0 ? serie : nil
                        e.series = series > 0 ? series : nil
                        e.descansoSeg = descanso > 0 ? descanso : nil
                    }
                }
            }
        }
        #endif
        guard let tipo = acao, ["serieFeita", "esteiraFeita", "pular", "escolher"].contains(tipo),
              let id = msg["id"] as? String, let sessaoId = msg["sessaoId"] as? String,
              let exercicioId = msg["exercicioId"] as? String else { return }
        var aviso: [String: Any] = ["id": id, "acao": tipo, "sessaoId": sessaoId, "exercicioId": exercicioId]
        if let i = msg["i"] as? Int { aviso["i"] = i }
        fila.async {
            // O relógio manda de novo o que não foi confirmado.
            if self.pendentes.contains(where: { ($0["id"] as? String) == id }) { return }
            self.pendentes.append(aviso)
        }
        DispatchQueue.main.async { self.aoReceberAcao?(aviso) }
    }
}
