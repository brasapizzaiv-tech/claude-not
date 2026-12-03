import Foundation
import HealthKit
import WatchConnectivity
import WatchKit

// O APP DO RELÓGIO — o cérebro (03/12/2026, pedido do Rafael).
//
// O treino continua sendo do iPhone (a tela do treino, que vem do site): é
// lá que se marca série e exercício. O relógio recebe o estado pelo
// WatchConnectivity (o TreinoAoVivoPlugin.swift do iPhone manda a cada
// mudança) e mostra grande: o exercício, "série 2 de 4", o descanso contando
// para trás, o total e os batimentos.
//
// Para a tela ficar acesa e o app na frente o treino todo (como o app Treino
// da Apple), o relógio abre uma SESSÃO DE TREINO do HealthKit
// (HKWorkoutSession, musculação). No fim ela vira um treino no app Saúde com
// os batimentos e as calorias do relógio, marcado com o id do treino
// (HKMetadataKeyExternalUUID = sessaoId). O iPhone (SaudePlugin) vê que o
// relógio já gravou e não grava outro por cima.
//
// O botão "Descanso" começa o descanso da série da vez aqui mesmo e avisa o
// iPhone (a Live Activity da tela bloqueada recomeça a volta também).

/// O treino como o iPhone manda (mesmos nomes do TreinoAoVivoPlugin.swift).
struct EstadoDoTreino: Equatable {
    var ativo: Bool
    var sessaoId: String
    var nome: String
    var inicio: Date
    var feitos: Int
    var total: Int
    var atual: String?
    var serie: Int?
    var series: Int?
    var descansoSeg: Int?
    var volta: Int
    var voltaInicio: Date
    var fimDescanso: Date?
    /// "2x10 · 7 kg" (a série da vez) e o próximo exercício.
    var serieTexto: String?
    var proximo: String?

    init?(_ d: [String: Any]) {
        guard let sessaoId = d["sessaoId"] as? String, !sessaoId.isEmpty else { return nil }
        ativo = (d["ativo"] as? Bool) ?? false
        self.sessaoId = sessaoId
        nome = (d["nome"] as? String) ?? "Treino"
        inicio = (d["inicio"] as? Date) ?? Date()
        feitos = (d["feitos"] as? Int) ?? 0
        total = (d["total"] as? Int) ?? 0
        // O iPhone manda "" e 0 no lugar de "nada" (dicionário de plist).
        let positivo: (Any?) -> Int? = { v in
            guard let n = v as? Int, n > 0 else { return nil }
            return n
        }
        let vazio: (Any?) -> String? = { v in
            guard let s = v as? String, !s.isEmpty else { return nil }
            return s
        }
        atual = vazio(d["atual"])
        serieTexto = vazio(d["serieTexto"])
        proximo = vazio(d["proximo"])
        serie = positivo(d["serie"])
        series = positivo(d["series"])
        descansoSeg = positivo(d["descansoSeg"])
        volta = (d["volta"] as? Int) ?? 1
        voltaInicio = (d["voltaInicio"] as? Date) ?? inicio
        fimDescanso = d["fimDescanso"] as? Date
    }
}

final class Treino: NSObject, ObservableObject {
    static let shared = Treino()

    @Published private(set) var estado: EstadoDoTreino?
    @Published private(set) var batimentos: Int?
    @Published private(set) var calorias: Int?
    @Published private(set) var sessaoRodando = false

    private let saude = HKHealthStore()
    private var sessao: HKWorkoutSession?
    private var construtor: HKLiveWorkoutBuilder?
    /// O id do treino da sessão de treino aberta (para gravar no Saúde).
    private var sessaoDoTreino: String?
    /// Para vibrar uma vez só quando o descanso acaba.
    private var avisouFimDe: Date?
    private var relogio: Timer?

    override init() {
        super.init()
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
        // De segundo em segundo: vibra o pulso quando o descanso acaba.
        relogio = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            self?.conferirFimDoDescanso()
        }
    }

    // ------------------------------------------------------------------
    // O que vem do iPhone
    // ------------------------------------------------------------------
    fileprivate func receber(_ dados: [String: Any]) {
        let novo = EstadoDoTreino(dados)
        DispatchQueue.main.async {
            if let novo, novo.ativo {
                self.estado = novo
                // Treino aberto no iPhone: a sessão de treino liga aqui também
                // (se o app está na frente; senão, quando o aluno abrir).
                if self.sessao == nil { self.iniciarSessao() }
            } else {
                self.estado = nil
                Task { await self.encerrarSessao() }
            }
        }
    }

    /// O iPhone abriu o app com um treino (startWatchApp) ou o aluno abriu.
    func iniciarSessao() {
        guard sessao == nil, HKHealthStore.isHealthDataAvailable() else { return }
        let gravar: Set<HKSampleType> = [HKObjectType.workoutType()]
        var ler: Set<HKObjectType> = [HKObjectType.workoutType()]
        if let bpm = HKObjectType.quantityType(forIdentifier: .heartRate) { ler.insert(bpm) }
        if let kcal = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) { ler.insert(kcal) }
        saude.requestAuthorization(toShare: gravar, read: ler) { [weak self] ok, _ in
            guard ok, let self else { return }
            DispatchQueue.main.async { self.abrirSessao() }
        }
    }

    private func abrirSessao() {
        guard sessao == nil else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = .traditionalStrengthTraining
        config.locationType = .indoor
        do {
            let s = try HKWorkoutSession(healthStore: saude, configuration: config)
            let c = s.associatedWorkoutBuilder()
            c.dataSource = HKLiveWorkoutDataSource(healthStore: saude, workoutConfiguration: config)
            s.delegate = self
            c.delegate = self
            let comeco = estado?.inicio ?? Date()
            s.startActivity(with: comeco)
            c.beginCollection(withStart: comeco) { _, _ in }
            sessao = s
            construtor = c
            sessaoDoTreino = estado?.sessaoId
            sessaoRodando = true
        } catch {
            sessao = nil
            construtor = nil
        }
    }

    /// Fecha a sessão e grava o treino no Saúde, com o id do treino.
    func encerrarSessao() async {
        guard let s = sessao, let c = construtor else { return }
        sessao = nil
        construtor = nil
        let id = sessaoDoTreino
        sessaoDoTreino = nil
        await MainActor.run { self.sessaoRodando = false; self.batimentos = nil; self.calorias = nil }
        s.end()
        do {
            try await c.endCollection(at: Date())
            if let id {
                try await c.addMetadata([HKMetadataKeyExternalUUID: id])
            }
            _ = try await c.finishWorkout()
        } catch {
            // Sem permissão do Saúde ou sessão já fechada: segue.
        }
    }

    // ------------------------------------------------------------------
    // O botão "Descanso"
    // ------------------------------------------------------------------
    func descanso() {
        guard var e = estado else { return }
        let agora = Date()
        e.volta += 1
        e.voltaInicio = agora
        let seg = e.descansoSeg ?? 0
        e.fimDescanso = seg > 0 ? agora.addingTimeInterval(TimeInterval(seg)) : nil
        estado = e
        WKInterfaceDevice.current().play(.start)
        // O iPhone recomeça a volta na tela bloqueada e manda o estado de volta.
        let msg: [String: Any] = ["acao": "descanso", "sessaoId": e.sessaoId]
        if WCSession.default.activationState == .activated && WCSession.default.isReachable {
            WCSession.default.sendMessage(msg, replyHandler: nil, errorHandler: nil)
        } else {
            WCSession.default.transferUserInfo(msg)
        }
    }

    private func conferirFimDoDescanso() {
        guard let fim = estado?.fimDescanso, fim <= Date(), avisouFimDe != fim else { return }
        // Só vibra se o descanso acabou agora (não um de muito tempo atrás).
        if Date().timeIntervalSince(fim) < 5 {
            WKInterfaceDevice.current().play(.notification)
        }
        avisouFimDe = fim
    }
}

// ----------------------------------------------------------------------
// WatchConnectivity: o iPhone manda o estado e pede para encerrar.
// ----------------------------------------------------------------------
extension Treino: WCSessionDelegate {
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        // O último estado que o iPhone deixou (se o app abriu agora).
        let ultimo = session.receivedApplicationContext
        if !ultimo.isEmpty { receber(ultimo) }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        receber(applicationContext)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        receber(message)
    }

    /// "encerrar": fecha a sessão (grava no Saúde) e só então responde, para o
    /// iPhone não gravar outro treino por cima.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        if (message["acao"] as? String) == "encerrar" {
            Task {
                await self.encerrarSessao()
                await MainActor.run { self.estado = nil }
                replyHandler(["ok": true])
            }
            return
        }
        receber(message)
        replyHandler(["ok": true])
    }
}

// ----------------------------------------------------------------------
// HealthKit: batimentos ao vivo.
// ----------------------------------------------------------------------
extension Treino: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {}

    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {}

    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        if let tipo = HKQuantityType.quantityType(forIdentifier: .heartRate),
           collectedTypes.contains(tipo),
           let ultimo = workoutBuilder.statistics(for: tipo)?.mostRecentQuantity() {
            let bpm = ultimo.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
            DispatchQueue.main.async { self.batimentos = Int(bpm.rounded()) }
        }
        if let tipo = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned),
           collectedTypes.contains(tipo),
           let soma = workoutBuilder.statistics(for: tipo)?.sumQuantity() {
            let kcal = soma.doubleValue(for: .kilocalorie())
            DispatchQueue.main.async { self.calorias = Int(kcal.rounded()) }
        }
    }
}
