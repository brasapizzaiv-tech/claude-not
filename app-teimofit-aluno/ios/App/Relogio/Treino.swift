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
// O "FEITO" QUE SUMIA (16/12/2026, aviso do Rafael): com o iPhone bloqueado
// a tela do treino dorme, o próximo exercício não chegava aqui e o botão
// ficava apagado. Agora o iPhone manda o treino inteiro que falta, e a tela
// daqui é sempre "o que ele mandou por último" (`recebido`) com o que foi
// tocado no relógio e ele ainda não confirmou (`acoes`) por cima — ver
// Ordem.swift. O relógio anda sozinho até o fim do treino; quando o iPhone
// acorda, aplica tudo, confirma pelos ids (`aplicadas`) e os dois batem. O
// que não foi confirmado fica guardado e é mandado de novo.
//
// A MESMA ORDEM NOS DOIS (16/12/2026): tocar em outro exercício no iPhone
// traz o relógio junto; "Pular" e escolher na lista daqui mudam o iPhone.
//
// OS SEGUNDOS QUE PULAVAM (08/12/2026, aviso do Rafael): o ✓ começava o
// descanso aqui e, um ou dois segundos depois, chegava a volta do iPhone
// com a hora DELE (ou um estado antigo, de antes da volta) e o descanso
// pulava. Agora a volta que o relógio começou vale contra o que o iPhone
// mandar de igual ou mais velho (`voltaLocal`), e a hora do toque vai junto
// no aviso, para ele contar do mesmo instante. O desenho dos segundos está
// no RelogioApp.swift (contados a partir do início do treino).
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
    /// Tudo que falta, na ordem (o primeiro é o da vez).
    var lista: [ExercicioDaFila]
    /// O site mandou a lista? (um site antigo só manda o da vez)
    var temLista: Bool
    /// Os toques do relógio que o iPhone já contou.
    var aplicadas: Set<String>
    /// Quando o iPhone mandou: um estado mais velho não passa por cima.
    var envio: Date?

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
        envio = d["envio"] as? Date
        aplicadas = []
        if let dados = (d["aplicadas"] as? String)?.data(using: .utf8),
           let ids = (try? JSONSerialization.jsonObject(with: dados)) as? [String] {
            aplicadas = Set(ids)
        }
        lista = []
        temLista = false
        if let recebida = ExercicioDaFila.ler(d["lista"] as? String) {
            lista = recebida
            temLista = true
        } else if let id = exercicioId {
            lista = [ExercicioDaFila(
                id: id, nome: atual ?? "", aerobico: aerobico, acessorio: acessorio,
                texto: serieTexto, plano: plano, pos: serieIndex ?? 0,
                descanso: descansoSeg ?? 0, depois: false, ordem: 0
            )]
        }
    }

    /// O mesmo treino com os toques daqui por cima: o exercício da vez, a
    /// série e o próximo saem da fila refeita.
    func com(_ acoes: [AcaoDoRelogio]) -> EstadoDoTreino {
        var f = FilaDoTreino(lista: lista, feitos: feitos)
        for a in acoes { f.aplicar(a) }
        var e = self
        e.lista = f.emOrdem
        e.feitos = f.feitos
        let vez = e.lista.first
        e.exercicioId = vez?.id
        e.atual = vez?.nome
        e.aerobico = vez?.aerobico ?? false
        e.acessorio = vez?.acessorio
        e.plano = vez?.plano ?? []
        e.serieIndex = vez?.pos
        e.serieTexto = vez?.texto
        e.descansoSeg = nil
        if let v = vez {
            if v.descanso > 0 { e.descansoSeg = v.descanso }
            if v.pos < v.plano.count, !v.plano[v.pos].texto.isEmpty { e.serieTexto = v.plano[v.pos].texto }
        }
        if temLista {
            let depois = e.lista.count > 1 ? e.lista[1] : nil
            e.proximo = depois?.nome
            e.proximoAcessorio = depois?.acessorio
        }
        return e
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
    @Published private(set) var sessaoRodando = false
    /// Entre um exercício e o próximo (ver o topo do arquivo); nil = treinando.
    @Published private(set) var troca: Troca?
    /// O exercício cuja troca o aluno já fechou no ▶ (a confirmação do
    /// iPhone, que chega depois, não abre a troca de novo).
    private var trocaFechadaDe: String?
    /// A volta que o relógio começou (✓ ou Descanso): ver o topo.
    private var voltaLocal: (inicio: Date, fim: Date?)?
    /// O último estado do iPhone, sem os toques daqui por cima.
    private var recebido: EstadoDoTreino?
    /// O que foi tocado aqui e o iPhone ainda não confirmou (fica guardado:
    /// o app do relógio pode fechar no meio).
    private var acoes: [AcaoDoRelogio] = [] {
        didSet { UserDefaults.standard.set(try? JSONEncoder().encode(acoes), forKey: Treino.chaveDasAcoes) }
    }
    private static let chaveDasAcoes = "acoesDoTreino"
    /// Quando cada toque foi mandado pela última vez.
    private var mandadaEm: [String: Date] = [:]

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
        if let dados = UserDefaults.standard.data(forKey: Treino.chaveDasAcoes),
           let guardadas = try? JSONDecoder().decode([AcaoDoRelogio].self, from: dados) {
            acoes = guardadas
        }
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
        let doIphone = EstadoDoTreino(dados)
        DispatchQueue.main.async {
            guard let novo = doIphone, novo.ativo else {
                self.limpar()
                Task { await self.encerrarSessao() }
                return
            }
            // Um estado atrasado (a fila do sistema não garante a ordem) faria
            // o treino andar para trás.
            if let velho = self.recebido, velho.sessaoId == novo.sessaoId,
               let a = velho.envio, let b = novo.envio, b < a { return }
            self.recebido = novo
            // Confirmado pelo iPhone, ou de outro treino: já não conta.
            // (Site antigo, sem a lista: vale só o que ele mandou.)
            self.acoes = self.acoes.filter {
                novo.temLista && $0.sessaoId == novo.sessaoId && !novo.aplicadas.contains($0.id)
            }
            let antes = self.estado
            self.refazer()
            self.conferirTroca(antes: antes)
            if let est = self.esteira, est.exercicioId != self.estado?.exercicioId { self.esteira = nil }
            self.reenviarAtrasadas()
            // Treino aberto no iPhone: a sessão de treino liga aqui também
            // (se o app está na frente; senão, quando o aluno abrir).
            if self.sessao == nil { self.iniciarSessao() }
        }
    }

    /// A tela: o que o iPhone mandou + os toques daqui + a volta daqui.
    private func refazer() {
        guard var e = recebido?.com(acoes) else {
            estado = nil
            return
        }
        // A volta começada aqui vale contra a do iPhone igual ou mais velha.
        if let l = voltaLocal {
            if e.voltaInicio.timeIntervalSince(l.inicio) < 2 {
                e.voltaInicio = l.inicio
                e.fimDescanso = l.fim
            } else {
                voltaLocal = nil
            }
        }
        estado = e
    }

    /// Terminou um exercício (no iPhone) e veio o próximo: tela de troca de
    /// máquina. Desmarcou, ou o aluno escolheu outro no iPhone: sai dela.
    private func conferirTroca(antes: EstadoDoTreino?) {
        guard let antes, let e = estado, antes.sessaoId == e.sessaoId, let vez = e.exercicioId else {
            troca = nil
            return
        }
        if e.aerobico || e.feitos < antes.feitos {
            troca = nil
        } else if let id = antes.exercicioId, vez != id {
            let terminou = e.feitos > antes.feitos && !e.lista.contains(where: { $0.id == id })
            if terminou && id != trocaFechadaDe {
                troca = Troca(exercicioId: id, nome: antes.atual ?? "")
            } else {
                troca = nil
            }
        }
    }

    /// O treino acabou.
    private func limpar() {
        recebido = nil
        estado = nil
        troca = nil
        trocaFechadaDe = nil
        voltaLocal = nil
        acoes = []
        mandadaEm = [:]
    }

    /// O iPhone abriu o app com um treino (startWatchApp) ou o aluno abriu.
    func iniciarSessao() {
        #if FOTOS
        return
        #else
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
        #endif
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

    /// "Próxima série": ver o topo do arquivo. Nunca espera o iPhone: feita a
    /// última, o próximo da lista já entra (na troca de máquina).
    func proximaSerie() {
        guard let vez = estado?.lista.first, !vez.aerobico else { return }
        let serie = vez.pos < vez.plano.count
            ? vez.plano[vez.pos]
            : SerieDoPlano(texto: "", descanso: vez.descanso, i: -1)
        let agora = Date()
        let fim: Date? = serie.descanso > 0 ? agora.addingTimeInterval(TimeInterval(serie.descanso)) : nil
        voltaLocal = (inicio: agora, fim: fim)
        registrar("serieFeita", vez.id, i: serie.i, descanso: serie.descanso, quando: agora)
        if let e = estado, let novo = e.exercicioId, novo != vez.id, !e.aerobico {
            trocaFechadaDe = nil
            troca = Troca(exercicioId: vez.id, nome: vez.nome)
        }
        WKInterfaceDevice.current().play(.success)
    }

    /// "Pular e fazer depois": a máquina está ocupada, vai para o fim.
    func pular() {
        guard let e = estado, e.lista.count > 1, let vez = e.lista.first else { return }
        esteira = nil
        registrar("pular", vez.id)
        if estado?.aerobico == true { troca = nil }
        WKInterfaceDevice.current().play(.click)
    }

    /// Escolheu na lista: é o da vez, aqui e no iPhone.
    func escolher(_ id: String) {
        guard let e = estado, e.lista.contains(where: { $0.id == id }) else { return }
        troca = nil
        guard e.exercicioId != id else { return }
        esteira = nil
        registrar("escolher", id)
        WKInterfaceDevice.current().play(.click)
    }

    /// Guarda o toque, refaz a tela na hora e manda para o iPhone.
    private func registrar(_ acao: String, _ exercicioId: String, i: Int = -1, descanso: Int = 0, quando: Date = Date()) {
        guard let sessaoId = recebido?.sessaoId else { return }
        let a = AcaoDoRelogio(id: UUID().uuidString, acao: acao, sessaoId: sessaoId,
                              exercicioId: exercicioId, i: i, descanso: descanso, quando: quando)
        acoes.append(a)
        refazer()
        mandadaEm[a.id] = Date()
        enviar(mensagem(a))
    }

    /// O toque e como a tela ficou (para a tela bloqueada do iPhone, que não
    /// depende da tela do treino acordada).
    private func mensagem(_ a: AcaoDoRelogio) -> [String: Any] {
        var m: [String: Any] = [
            "acao": a.acao, "id": a.id, "sessaoId": a.sessaoId, "exercicioId": a.exercicioId,
            "i": a.i, "d": a.descanso, "quando": a.quando,
        ]
        if let e = estado {
            m["telaAtual"] = e.atual ?? ""
            m["telaFeitos"] = e.feitos
            m["telaSerie"] = e.plano.isEmpty ? 0 : min((e.serieIndex ?? 0) + 1, e.plano.count)
            m["telaSeries"] = e.plano.count
            m["telaDescanso"] = e.descansoSeg ?? 0
        }
        return m
    }

    /// O que o iPhone não confirmou em 15 s vai de novo (ele não conta duas
    /// vezes: reconhece pelo id).
    private func reenviarAtrasadas() {
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return }
        let agora = Date()
        for a in acoes where agora.timeIntervalSince(mandadaEm[a.id] ?? .distantPast) > 15 {
            mandadaEm[a.id] = agora
            WCSession.default.sendMessage(mensagem(a), replyHandler: nil, errorHandler: nil)
        }
    }

    /// "Começar": chegou na máquina, a tela volta a ser a do exercício.
    func comecarProximo() {
        trocaFechadaDe = troca?.exercicioId
        troca = nil
        WKInterfaceDevice.current().play(.start)
    }

    /// "Descanso": só começa o descanso da série da vez.
    func descanso() {
        guard let e = estado else { return }
        let agora = Date()
        let seg: Int = {
            if let p = e.serieIndex, p < e.plano.count { return e.plano[p].descanso }
            return e.descansoSeg ?? 0
        }()
        let fim: Date? = seg > 0 ? agora.addingTimeInterval(TimeInterval(seg)) : nil
        voltaLocal = (inicio: agora, fim: fim)
        refazer()
        WKInterfaceDevice.current().play(.start)
        // O iPhone recomeça a volta na tela bloqueada e manda o estado de volta.
        enviar(["acao": "descanso", "sessaoId": e.sessaoId, "d": seg, "quando": agora])
    }

    func iniciarEsteira() {
        guard let e = estado, let id = e.exercicioId else { return }
        esteira = Esteira(exercicioId: id, inicio: Date(), distanciaAntes: distancia)
        WKInterfaceDevice.current().play(.start)
    }

    /// "Terminar": o aeróbico fica feito no iPhone.
    func terminarEsteira() {
        guard let est = esteira else { return }
        esteira = nil
        registrar("esteiraFeita", est.exercicioId)
        WKInterfaceDevice.current().play(.stop)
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

    /// O iPhone voltou a ficar por perto: manda o que ele não confirmou.
    func sessionReachabilityDidChange(_ session: WCSession) {
        DispatchQueue.main.async { self.reenviarAtrasadas() }
    }

    /// "encerrar": fecha a sessão (grava no Saúde) e só então responde, para o
    /// iPhone não gravar outro treino por cima.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        if (message["acao"] as? String) == "encerrar" {
            Task {
                await self.encerrarSessao()
                await MainActor.run { self.limpar() }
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

#if FOTOS
// O teste das telas (scripts/relogio-fotos.sh): treinos inventados, com os
// nomes e os pesos que mais apertam a tela. Não entra no app da loja.
extension Treino {
    func posarParaFoto(_ caso: String) {
        let agora = Date()
        func exercicio(_ id: String, _ nome: String, _ textos: [String], pos: Int = 0, acessorio: String? = nil) -> [String: Any] {
            var d: [String: Any] = [
                "id": id, "n": nome, "a": false, "pos": pos, "d": 90, "dep": false,
                "p": textos.map { ["t": $0, "d": 90, "i": 0] as [String: Any] },
            ]
            if let acessorio { d["ac"] = acessorio }
            return d
        }
        let supino = exercicio("1", "Supino reto com Halteres*", ["4 séries · 14 kg"] + Array(repeating: "4 séries · 16 kg", count: 3), pos: 1)
        let comprido = exercicio("2", "Abdução quadril 4 apoios com elástico (estabilização lombar e força de glúteos)",
                                 Array(repeating: "4 séries · 102,5 kg", count: 4), acessorio: "Barra neutra")
        let puxada = exercicio("3", "Puxada neutra *alongar, puxar e esmagar as escápulas", Array(repeating: "12 séries · 7,5 kg", count: 12), pos: 9)
        let lista: [[String: Any]]
        switch caso {
        case "comprido", "troca-acessorio": lista = [comprido, supino, puxada]
        case "puxada": lista = [puxada, supino]
        default: lista = [supino, comprido, puxada]
        }
        let ordenada = lista.enumerated().map { n, d in d.merging(["o": n]) { _, b in b } }
        let json = String(data: (try? JSONSerialization.data(withJSONObject: ordenada)) ?? Data(), encoding: .utf8) ?? "[]"
        var d: [String: Any] = [
            "ativo": true, "sessaoId": "foto", "nome": "Treino A", "inicio": agora.addingTimeInterval(-399),
            "feitos": 2, "total": 9, "volta": 2, "voltaInicio": agora.addingTimeInterval(-20), "lista": json, "envio": agora,
        ]
        if caso != "comprido" { d["fimDescanso"] = agora.addingTimeInterval(64) }
        receber(d)
        DispatchQueue.main.async {
            self.batimentos = 142
            self.calorias = 239
            if caso.hasPrefix("troca") { self.troca = Troca(exercicioId: "0", nome: "Remada") }
        }
    }
}
#endif
