import Foundation
import HealthKit
import WatchConnectivity
import WatchKit

// O APP DO RELÓGIO — o cérebro (03/12/2026, pedido do Rafael).
//
// O treino continua sendo do iPhone (a tela do treino, que vem do site): é
// lá que fica o que foi feito. O relógio recebe o estado pelo
// WatchConnectivity (o TreinoAoVivoPlugin.swift do iPhone manda a cada
// mudança) e mostra grande: o exercício, "série 2 de 4", o descanso contando
// para trás, o total, batimentos e calorias.
//
// Para a tela ficar acesa e o app na frente o treino todo (como o app Treino
// da Apple), o relógio abre uma SESSÃO DE TREINO do HealthKit
// (HKWorkoutSession, musculação). No fim ela vira um treino no app Saúde com
// os batimentos e as calorias do relógio, marcado com o id do treino
// (HKMetadataKeyExternalUUID = sessaoId). O iPhone (SaudePlugin) vê que o
// relógio já gravou e não grava outro por cima.
//
// Botões (2ª/3ª versão, fotos do Rafael de 03/12):
//   - "Próxima série": esta série está feita — o descanso DELA começa aqui e
//     na tela bloqueada, e o iPhone marca a série (no exercício sem séries
//     por linha, "3x12", ele conta; na última, o exercício fica feito).
//   - "Descanso": só começa o descanso da série da vez.
//   - Aeróbico (esteira): "Iniciar" — só aí contam o tempo e a distância —
//     e "Terminar", que deixa o aeróbico feito no iPhone.
//
// A TROCA DE MÁQUINA (08/12/2026, aviso do Rafael): feita a última série de
// um exercício, o relógio não pula direto para o próximo como se já desse
// para começar. Fica uma tela de troca: "A seguir: <próximo>", o descanso
// da última série contando (ou o tempo andando, se ela não tem descanso) e
// o botão ▶ "Começar", que o aluno toca quando chegou na máquina.
//
// OS SEGUNDOS QUE PULAVAM (08/12/2026, aviso do Rafael): o ✓ começava o
// descanso aqui e, um ou dois segundos depois, chegava a volta do iPhone
// com a hora DELE (ou um estado antigo, de antes da volta) e o descanso
// pulava. Agora a volta que o relógio começou vale por 15 s contra o que o
// iPhone mandar de igual ou mais velho (`voltaLocal`). O desenho dos
// segundos está no RelogioApp.swift (contados a partir do início do treino).
//
// O ACESSÓRIO (08/12/2026): "barra neutra", "triângulo" — o professor marca
// no exercício e o relógio mostra ("Pegue: triângulo" na troca de máquina).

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
    /// O acessório do exercício da vez e o do próximo ("barra neutra").
    var acessorio: String?
    var proximoAcessorio: String?
    /// O exercício da vez, se é aeróbico (esteira), o plano das séries e a
    /// posição da série da vez nele.
    var exercicioId: String?
    var aerobico: Bool
    var plano: [SerieDoPlano]
    var serieIndex: Int?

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
        acessorio = vazio(d["acessorio"])
        proximoAcessorio = vazio(d["proximoAcessorio"])
        serie = positivo(d["serie"])
        series = positivo(d["series"])
        descansoSeg = positivo(d["descansoSeg"])
        volta = (d["volta"] as? Int) ?? 1
        voltaInicio = (d["voltaInicio"] as? Date) ?? inicio
        fimDescanso = d["fimDescanso"] as? Date
        exercicioId = vazio(d["exercicioId"])
        aerobico = (d["aerobico"] as? Bool) ?? false
        plano = SerieDoPlano.ler(d["plano"] as? String)
        let i = (d["serieIndex"] as? Int) ?? -1
        serieIndex = i >= 0 ? i : nil
    }
}

/// Uma série do plano: "2x10 · 7 kg", o descanso dela e a posição na lista
/// do exercício (i = -1 no exercício sem séries por linha).
struct SerieDoPlano: Equatable {
    var texto: String
    var descanso: Int
    var i: Int

    static func ler(_ json: String?) -> [SerieDoPlano] {
        guard let json, let dados = json.data(using: .utf8),
              let lista = try? JSONSerialization.jsonObject(with: dados) as? [[String: Any]] else { return [] }
        return lista.map { item in
            SerieDoPlano(
                texto: (item["t"] as? String) ?? "",
                descanso: (item["d"] as? Int) ?? 0,
                i: (item["i"] as? Int) ?? -1
            )
        }
    }
}

/// A troca de máquina: o exercício que acabou de ser feito.
struct Troca: Equatable {
    var exercicioId: String
    var nome: String
}

/// A esteira (aeróbico): só conta a partir do toque em "Iniciar".
struct Esteira: Equatable {
    var exercicioId: String
    var inicio: Date
    /// A distância que o relógio já tinha medido no treino quando começou.
    var distanciaAntes: Double
}

final class Treino: NSObject, ObservableObject {
    static let shared = Treino()

    @Published private(set) var estado: EstadoDoTreino?
    @Published private(set) var batimentos: Int?
    @Published private(set) var calorias: Int?
    /// Distância andada/corrida no treino todo (metros), para a esteira.
    @Published private(set) var distancia: Double = 0
    @Published private(set) var esteira: Esteira?
    /// Séries já feitas aqui que o iPhone ainda não confirmou (por exercício).
    @Published private(set) var posLocal: [String: Int] = [:]
    @Published private(set) var sessaoRodando = false
    /// Entre um exercício e o próximo (ver o topo do arquivo); nil = treinando.
    @Published private(set) var troca: Troca?
    /// O exercício cuja troca o aluno já fechou no ▶ (a confirmação do
    /// iPhone, que chega depois, não abre a troca de novo).
    private var trocaFechadaDe: String?
    /// A volta que o relógio começou (✓ ou Descanso) e quando: ver o topo.
    private var voltaLocal: (inicio: Date, fim: Date?, quando: Date)?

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
        let recebido = EstadoDoTreino(dados)
        DispatchQueue.main.async {
            if var novo = recebido, novo.ativo {
                // A volta começada aqui vale contra a do iPhone que chega
                // logo depois (a mesma, com a hora dele, ou uma mais velha).
                if let l = self.voltaLocal {
                    if Date().timeIntervalSince(l.quando) < 15,
                       novo.voltaInicio.timeIntervalSince(l.inicio) < 5 {
                        novo.voltaInicio = l.inicio
                        novo.fimDescanso = l.fim
                    } else {
                        self.voltaLocal = nil
                    }
                }
                // O iPhone já confirmou o que foi feito aqui: vale o dele.
                if let id = novo.exercicioId, let local = self.posLocal[id],
                   let doIphone = novo.serieIndex, doIphone >= local {
                    self.posLocal[id] = nil
                }
                // Terminou um exercício (no relógio ou no iPhone) e veio o
                // próximo: tela de troca de máquina. Desmarcou: sai dela.
                if let antes = self.estado, antes.sessaoId == novo.sessaoId {
                    if novo.feitos > antes.feitos, novo.exercicioId != antes.exercicioId,
                       novo.exercicioId != nil, !novo.aerobico, self.troca == nil,
                       let id = antes.exercicioId, id != self.trocaFechadaDe {
                        self.troca = Troca(exercicioId: id, nome: antes.atual ?? "")
                    } else if novo.feitos < antes.feitos {
                        self.troca = nil
                    }
                } else {
                    self.troca = nil
                }
                // Mudou de exercício: o que era local do anterior já não vale.
                self.posLocal = self.posLocal.filter { $0.key == novo.exercicioId }
                if let est = self.esteira, est.exercicioId != novo.exercicioId { self.esteira = nil }
                // A esteira tem o próprio "Iniciar": sem tela de troca.
                if novo.aerobico { self.troca = nil }
                self.estado = novo
                // Treino aberto no iPhone: a sessão de treino liga aqui também
                // (se o app está na frente; senão, quando o aluno abrir).
                if self.sessao == nil { self.iniciarSessao() }
            } else {
                self.estado = nil
                self.troca = nil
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
        if let km = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) { ler.insert(km) }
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
            let fonte = HKLiveWorkoutDataSource(healthStore: saude, workoutConfiguration: config)
            // A esteira: a musculação não mede distância sozinha.
            if let km = HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning) {
                fonte.enableCollection(for: km, predicate: nil)
            }
            c.dataSource = fonte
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
        await MainActor.run {
            self.sessaoRodando = false
            self.batimentos = nil
            self.calorias = nil
            self.distancia = 0
            self.esteira = nil
            self.posLocal = [:]
            self.troca = nil
            self.voltaLocal = nil
        }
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
    // Os botões
    // ------------------------------------------------------------------

    /// A posição da série da vez (com o que já foi feito aqui e o iPhone
    /// ainda não confirmou).
    func posDaVez(_ e: EstadoDoTreino) -> Int? {
        guard !e.plano.isEmpty else { return nil }
        let doIphone = e.serieIndex ?? 0
        if let id = e.exercicioId, let local = posLocal[id] { return max(doIphone, local) }
        return doIphone
    }

    /// Todas as séries (ou a esteira) do exercício da vez já feitas aqui?
    func exercicioFeitoAqui(_ e: EstadoDoTreino) -> Bool {
        guard let id = e.exercicioId, let local = posLocal[id] else { return false }
        return local >= max(e.plano.count, 1)
    }

    /// "Próxima série": ver o topo do arquivo.
    func proximaSerie() {
        guard var e = estado, let id = e.exercicioId, let p = posDaVez(e), p < e.plano.count else { return }
        let serie = e.plano[p]
        let agora = Date()
        e.volta += 1
        e.voltaInicio = agora
        e.fimDescanso = serie.descanso > 0 ? agora.addingTimeInterval(TimeInterval(serie.descanso)) : nil
        estado = e
        voltaLocal = (agora, e.fimDescanso, agora)
        posLocal[id] = p + 1
        // A última série do exercício e ainda tem outro: troca de máquina já
        // aqui (o iPhone bloqueado só confirma quando a tela voltar).
        if p + 1 >= e.plano.count, e.proximo != nil {
            troca = Troca(exercicioId: id, nome: e.atual ?? "")
        }
        WKInterfaceDevice.current().play(.success)
        enviar([
            "acao": "serieFeita", "id": UUID().uuidString, "sessaoId": e.sessaoId,
            "exercicioId": id, "i": serie.i, "d": serie.descanso,
        ])
    }

    /// "Começar": chegou na máquina, a tela volta a ser a do exercício.
    func comecarProximo() {
        trocaFechadaDe = troca?.exercicioId
        troca = nil
        WKInterfaceDevice.current().play(.start)
    }

    /// "Descanso": só começa o descanso da série da vez.
    func descanso() {
        guard var e = estado else { return }
        let agora = Date()
        let seg: Int = {
            if let p = posDaVez(e), p < e.plano.count { return e.plano[p].descanso }
            return e.descansoSeg ?? 0
        }()
        e.volta += 1
        e.voltaInicio = agora
        e.fimDescanso = seg > 0 ? agora.addingTimeInterval(TimeInterval(seg)) : nil
        estado = e
        voltaLocal = (agora, e.fimDescanso, agora)
        WKInterfaceDevice.current().play(.start)
        // O iPhone recomeça a volta na tela bloqueada e manda o estado de volta.
        enviar(["acao": "descanso", "sessaoId": e.sessaoId, "d": seg])
    }

    func iniciarEsteira() {
        guard let e = estado, let id = e.exercicioId else { return }
        esteira = Esteira(exercicioId: id, inicio: Date(), distanciaAntes: distancia)
        WKInterfaceDevice.current().play(.start)
    }

    /// "Terminar": o aeróbico fica feito no iPhone.
    func terminarEsteira() {
        guard let e = estado, let est = esteira else { return }
        esteira = nil
        posLocal[est.exercicioId] = max(e.plano.count, 1)
        WKInterfaceDevice.current().play(.stop)
        enviar(["acao": "esteiraFeita", "id": UUID().uuidString, "sessaoId": e.sessaoId, "exercicioId": est.exercicioId])
    }

    /// Para o iPhone: na hora se ele está por perto; senão, fica na fila.
    private func enviar(_ msg: [String: Any]) {
        if WCSession.default.activationState == .activated && WCSession.default.isReachable {
            WCSession.default.sendMessage(msg, replyHandler: nil) { _ in
                WCSession.default.transferUserInfo(msg)
            }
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
// HealthKit: batimentos, calorias e distância ao vivo.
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
        if let tipo = HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning),
           collectedTypes.contains(tipo),
           let soma = workoutBuilder.statistics(for: tipo)?.sumQuantity() {
            let metros = soma.doubleValue(for: .meter())
            DispatchQueue.main.async { self.distancia = metros }
        }
        if let tipo = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned),
           collectedTypes.contains(tipo),
           let soma = workoutBuilder.statistics(for: tipo)?.sumQuantity() {
            let kcal = soma.doubleValue(for: .kilocalorie())
            DispatchQueue.main.async { self.calorias = Int(kcal.rounded()) }
        }
    }
}
