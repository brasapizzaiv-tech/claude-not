import HealthKit
import SwiftUI
import WatchKit

// O app do relógio do TeimoFit (03/12/2026). Ver Treino.swift.

@main
struct RelogioApp: App {
    @WKApplicationDelegateAdaptor(Delegado.self) private var delegado
    @StateObject private var treino = Treino.shared

    var body: some Scene {
        WindowGroup {
            #if FOTOS
            // Só no teste das telas (scripts/relogio-fotos.sh), nunca na loja.
            TelaDeFoto().environmentObject(treino)
            #else
            TelaDoTreino()
                .environmentObject(treino)
            #endif
        }
    }
}

/// O iPhone abre o app do relógio com um treino (HKHealthStore.startWatchApp):
/// a sessão de treino começa na hora, mesmo antes de o aluno olhar o pulso.
final class Delegado: NSObject, WKApplicationDelegate {
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        Treino.shared.iniciarSessao()
    }
}

private let verde = Color(red: 0xBE / 255, green: 0xF2 / 255, blue: 0x64 / 255)
private let tintaNoVerde = Color(red: 0x0B / 255, green: 0x1A / 255, blue: 0x00 / 255)
private let cinza = Color(white: 0.17)
private let apoio = Color.white.opacity(0.7)
/// Relógio de 40, 41 e 44 mm: o conteúdo passava da altura e subia até a
/// hora do sistema, em cima do nome. O cronômetro fica um pouco menor.
private let telaBaixa = WKInterfaceDevice.current().screenBounds.height < 230

// A tela do treino no relógio (4ª versão, prévia aprovada pelo Rafael em
// 08/12/2026): TUDO NO MESMO LUGAR em todo exercício — o nome com o espaço
// de duas linhas (a letra diminui se precisar) e a linha da série com o
// acessório; NO MEIO, o rótulo ("SÉRIE 1 DE 3"; era "VOLTA 1"), o
// cronômetro grande e o total; EMBAIXO, dois botões grandes com nome
// ("Descanso" e "Feito", que é também o toque duplo) — os redondos dos
// cantos eram pequenos para acertar no treino. Na troca de máquina, o nome
// é o do PRÓXIMO exercício, "Pegue: <acessório>" e um botão só, ▶ "Começar".
// No aeróbico, "Iniciar"/"Terminar" a esteira.
//
// PULAR E ESCOLHER (16/12/2026, pedido do Rafael: "a barra está ocupada"):
// tocar no nome do exercício (tem o sinal de lista ao lado) abre o que falta
// do treino, com "Pular e fazer depois" em cima. Tocar num exercício da
// lista passa para ele. O iPhone acompanha, e o relógio acompanha o iPhone.
//
// NADA CORTADO (17/12/2026, foto do Rafael): a linha de baixo do nome é só
// "4 séries · 16 kg" (quem escreve é o site, textoNoRelogio em series.ts — a
// explicação da professora fica no celular); o nome comprido diminui e, em
// último caso, perde o que está entre parênteses; e o botão que não cabe com
// o ícone fica só com o nome, sem encostar na borda.
struct TelaDoTreino: View {
    @EnvironmentObject private var treino: Treino
    @Environment(\.isLuminanceReduced) private var pulsoBaixo
    @State private var listaAberta = false

    var body: some View {
        if let e = treino.estado {
            NavigationStack {
                VStack(alignment: .leading, spacing: 2) {
                    cabecalho(e)

                    // Os números são desenhados aqui, de segundo em segundo, no
                    // compasso do INÍCIO DO TREINO (ver Numeros): o estilo de
                    // timer do sistema vira "<1 minuto" com o pulso baixo.
                    TimelineView(.periodic(from: e.inicio, by: 1)) { contexto in
                        Numeros(estado: e, agora: contexto.date, pulsoBaixo: pulsoBaixo,
                                batimentos: treino.batimentos, calorias: treino.calorias,
                                esteira: e.aerobico ? treino.esteira : nil,
                                distancia: treino.distancia,
                                feito: e.lista.isEmpty,
                                troca: treino.troca != nil,
                                serie: serieDaVez(e))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.top, 2)

                    Spacer(minLength: 2)
                    botoes(e)
                }
                .ignoresSafeArea(.container, edges: .bottom)
            }
            .sheet(isPresented: $listaAberta) {
                ListaDoTreino().environmentObject(treino)
            }
        } else {
            VStack(spacing: 8) {
                Image(systemName: "dumbbell.fill")
                    .font(.title2)
                    .foregroundColor(verde)
                Text("No iPhone, abra o treino e toque em INICIAR TREINO.")
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .foregroundColor(apoio)
            }
            .padding()
        }
    }

    /// O nome e a série: tocar abre o que falta do treino.
    private func cabecalho(_ e: EstadoDoTreino) -> some View {
        Button { listaAberta = true } label: {
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .top, spacing: 4) {
                    NomeQueCabe(nome: nomeNaTela(e))
                        .frame(maxWidth: .infinity, minHeight: 36, maxHeight: 36, alignment: .topLeading)
                    if e.lista.count > 1 {
                        Image(systemName: "list.bullet")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundColor(verde)
                            .padding(.top, 2)
                    }
                }
                linhaDaSerie(e)
                    .font(.system(size: 12))
                    .foregroundColor(apoio)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .frame(height: 15, alignment: .leading)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // Só o último falta: não há o que escolher (sem apagar a letra).
        .allowsHitTesting(e.lista.count > 1)
        .accessibilityHint("Pular ou escolher outro exercício")
    }

    @ViewBuilder
    private func botoes(_ e: EstadoDoTreino) -> some View {
        HStack(spacing: 6) {
            if e.lista.isEmpty {
                // Tudo feito: o treino é fechado no iPhone.
                Text(e.feitos >= e.total ? "Finalize no iPhone" : "Abra o iPhone para seguir")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundColor(verde)
                    .lineLimit(2)
                    .minimumScaleFactor(0.7)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity, minHeight: 44)
            } else if e.aerobico {
                if treino.esteira == nil {
                    BotaoGrande(icone: "play.fill", texto: "Iniciar", fundo: verde, tinta: tintaNoVerde,
                                descricao: "Iniciar a esteira", principal: true) { treino.iniciarEsteira() }
                } else {
                    BotaoGrande(icone: "stop.fill", texto: "Terminar", fundo: .red, tinta: .white,
                                descricao: "Terminar a esteira", principal: true) { treino.terminarEsteira() }
                }
            } else if treino.troca != nil {
                BotaoGrande(icone: "play.fill", texto: "Começar", fundo: verde, tinta: tintaNoVerde,
                            descricao: "Começar o próximo exercício", principal: true) { treino.comecarProximo() }
            } else {
                BotaoGrande(icone: "timer", texto: "Descanso", fundo: cinza, tinta: .white,
                            descricao: "Começar o descanso") { treino.descanso() }
                BotaoGrande(icone: "checkmark", texto: "Feito", fundo: verde, tinta: tintaNoVerde,
                            descricao: "Série feita", principal: true) { treino.proximaSerie() }
            }
        }
    }

    /// O exercício da vez (na troca de máquina, ele já é o próximo).
    private func nomeNaTela(_ e: EstadoDoTreino) -> String {
        if e.lista.isEmpty { return e.feitos >= e.total ? "Treino completo!" : e.nome }
        return e.atual ?? e.nome
    }

    /// "2x10 · 40 kg · barra neutra" (o acessório em verde); na troca,
    /// "Pegue: triângulo" (ou "A seguir · 2x10 · 40 kg").
    private func linhaDaSerie(_ e: EstadoDoTreino) -> Text {
        if treino.troca != nil {
            if let a = e.acessorio { return Text("Pegue: ") + Text(a).foregroundColor(verde) }
            return Text("A seguir · " + linhaDoExercicio(e))
        }
        let base = linhaDoExercicio(e)
        guard let a = e.acessorio else { return Text(base) }
        return Text(base.isEmpty ? "" : base + " · ") + Text(a).foregroundColor(verde)
    }

    /// A série da vez em texto ("2x10 · 7 kg").
    private func linhaDoExercicio(_ e: EstadoDoTreino) -> String {
        if e.lista.isEmpty { return "\(e.feitos) de \(e.total) exercícios" }
        if let t = e.serieTexto, !t.isEmpty { return t }
        if e.aerobico { return "Aeróbico" }
        return "Exercício \(min(e.feitos + 1, max(e.total, 1))) de \(e.total)"
    }

    /// "SÉRIE 2 DE 3" — a da vez (no descanso, a que vem depois dele).
    private func serieDaVez(_ e: EstadoDoTreino) -> String? {
        guard !e.aerobico, let p = e.serieIndex, !e.plano.isEmpty else { return nil }
        return "SÉRIE \(min(p + 1, e.plano.count)) DE \(e.plano.count)"
    }
}

/// O que falta do treino: pular o da vez ou passar para outro.
private struct ListaDoTreino: View {
    @EnvironmentObject private var treino: Treino
    @Environment(\.dismiss) private var fechar

    private var lista: [ExercicioDaFila] { return treino.estado?.lista ?? [] }

    var body: some View {
        NavigationStack {
            List {
                if lista.count > 1 {
                    Button {
                        treino.pular()
                        fechar()
                    } label: {
                        Label("Pular e fazer depois", systemImage: "forward.end.fill")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundColor(tintaNoVerde)
                    }
                    .listRowBackground(RoundedRectangle(cornerRadius: 12).fill(verde))
                }
                ForEach(lista) { x in
                    Button {
                        treino.escolher(x.id)
                        fechar()
                    } label: {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(x.nome)
                                .font(.system(size: 15, weight: .semibold))
                                .fixedSize(horizontal: false, vertical: true)
                            Text(detalhe(x))
                                .font(.system(size: 12))
                                .foregroundColor(daVez(x) ? verde : apoio)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                    }
                }
            }
            .navigationTitle("O que falta")
        }
    }

    private func daVez(_ x: ExercicioDaFila) -> Bool { return x.id == lista.first?.id }

    /// "Agora · 1 de 4 séries", "Ficou para depois · 0 de 3 séries".
    private func detalhe(_ x: ExercicioDaFila) -> String {
        let series = x.aerobico ? "Aeróbico" : "\(min(x.pos, x.series)) de \(x.series) séries"
        if daVez(x) { return "Agora · " + series }
        return x.depois ? "Ficou para depois · " + series : series
    }
}

/// O nome do exercício no espaço de duas linhas, sem "…": a letra diminui e,
/// se ainda não couber, sai o que está entre parênteses ("(com explicação)").
private struct NomeQueCabe: View {
    let nome: String

    private var curto: String {
        let s = nome
            .replacingOccurrences(of: "\\s*\\([^()]*\\)", with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
        return s.isEmpty ? nome : s
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            texto(nome, 15)
            texto(nome, 13)
            texto(curto, 15)
            texto(curto, 13)
            texto(curto, 12)
            texto(curto, 11)
            Text(curto)
                .font(.system(size: 11, weight: .semibold))
                .lineLimit(3)
                .minimumScaleFactor(0.7)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(nome)
    }

    private func texto(_ t: String, _ tamanho: CGFloat) -> some View {
        Text(t)
            .font(.system(size: tamanho, weight: .semibold))
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Os botões de baixo: grandes, com o nome escrito (pedido do Rafael,
/// 08/12/2026 — os redondos dos cantos eram difíceis de acertar).
private struct BotaoGrande: View {
    let icone: String
    let texto: String
    let fundo: Color
    let tinta: Color
    let descricao: String
    /// O botão principal da tela: é ele que o toque duplo aperta.
    var principal = false
    let acao: () -> Void

    var body: some View {
        Button(action: acao) {
            // Com o ícone quando cabe com folga; senão, só o nome (no 41 mm o
            // "Descanso" com o ícone encostava na borda da tela).
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 4) {
                    Image(systemName: icone)
                        .font(.system(size: 14, weight: .bold))
                    Text(texto)
                        .font(.system(size: 15, weight: .semibold))
                        .lineLimit(1)
                }
                Text(texto)
                    .font(.system(size: 15, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 8)
            .foregroundColor(tinta)
            .frame(maxWidth: .infinity, minHeight: 44, maxHeight: 44)
            .background(Capsule().fill(fundo))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(descricao)
        .modifier(ToqueDuplo(ligado: principal))
    }
}

/// O rótulo, o cronômetro grande (no meio), o total, batimentos e calorias.
///
/// OS SEGUNDOS (08/12/2026, aviso do Rafael: "dá umas puladas rápidas"): a
/// tela era redesenhada de segundo em segundo a partir de "agora", e esse
/// compasso recomeçava a cada batimento novo — um número ficava um instante
/// e pulava. Agora o compasso é o do início do treino, e todo tempo é
/// contado em segundos inteiros a partir dele: o total, a volta e o
/// descanso mudam juntos, uma vez por segundo, sem pular nem repetir.
private struct Numeros: View {
    let estado: EstadoDoTreino
    let agora: Date
    let pulsoBaixo: Bool
    let batimentos: Int?
    let calorias: Int?
    let esteira: Esteira?
    let distancia: Double
    let feito: Bool
    /// Entre um exercício e o próximo (troca de máquina).
    let troca: Bool
    /// "SÉRIE 2 DE 3" (nil = não sabe).
    let serie: String?

    var body: some View {
        VStack(alignment: .center, spacing: 0) {
            Text(rotulo)
                .font(.system(size: 10, weight: .semibold))
                .foregroundColor(apoio)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(height: 13)
            Text(grande)
                .font(.system(size: telaBaixa ? 34 : 40, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundColor(pulsoBaixo ? verde.opacity(0.6) : verde)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(height: telaBaixa ? 34 : 44)
            HStack(spacing: 8) {
                Text("TOTAL " + relogio(total))
                    .font(.system(size: 12, weight: .semibold))
                    .monospacedDigit()
                if let bpm = batimentos {
                    Label(String(bpm), systemImage: "heart.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(.red)
                }
                if let kcal = calorias {
                    Label(String(kcal), systemImage: "flame.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(.orange)
                }
            }
            .labelStyle(.titleAndIcon)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(height: 16)
        }
        .frame(maxWidth: .infinity)
    }

    /// Segundos inteiros desde o início do treino (o compasso da tela).
    private var total: Int {
        max(0, Int((agora.timeIntervalSince(estado.inicio) + 0.05).rounded(.down)))
    }

    /// Uma hora qualquer no mesmo compasso: o segundo do treino em que caiu.
    private func noCompasso(_ d: Date) -> Int {
        Int(d.timeIntervalSince(estado.inicio).rounded())
    }

    /// Quanto falta do descanso (negativo = já acabou).
    private var restaDoDescanso: Int? {
        estado.fimDescanso.map { noCompasso($0) - total }
    }

    private var rotulo: String {
        if estado.aerobico {
            guard let est = esteira else { return "TOQUE EM ▶ PARA COMEÇAR" }
            let km = max(0, distancia - est.distanciaAntes) / 1000
            return "ESTEIRA · " + String(format: "%.2f km", km).replacingOccurrences(of: ".", with: ",")
        }
        if troca {
            guard let resta = restaDoDescanso else { return "TROCA DE MÁQUINA" }
            return resta > 0 ? "DESCANSO · TROCA DE MÁQUINA" : "HORA DE COMEÇAR"
        }
        if feito { return "TUDO FEITO" }
        if let resta = restaDoDescanso {
            if resta > 0 { return serie.map { "DESCANSO · DEPOIS \($0)" } ?? "DESCANSO" }
            return serie.map { "HORA DA \($0)" } ?? "HORA DA PRÓXIMA SÉRIE"
        }
        return serie ?? "TEMPO DA SÉRIE"
    }

    /// O descanso para trás; acabado, o tempo passado dele; sem descanso, o
    /// tempo da série. Na esteira, o tempo desde o "Iniciar".
    private var grande: String {
        if estado.aerobico {
            guard let est = esteira else { return "0:00" }
            return relogio(total - noCompasso(est.inicio))
        }
        if let resta = restaDoDescanso {
            return resta > 0 ? relogio(resta) : "+" + relogio(-resta)
        }
        return relogio(total - noCompasso(estado.voltaInicio))
    }
}

/// 75 -> "1:15"; 3725 -> "1:02:05".
private func relogio(_ segundos: Int) -> String {
    let s = max(0, segundos)
    let h = s / 3600, m = (s % 3600) / 60, r = s % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
}

/// O toque duplo (watchOS 11+) aperta o botão principal; antes disso, nada.
private struct ToqueDuplo: ViewModifier {
    let ligado: Bool

    func body(content: Content) -> some View {
        if #available(watchOS 11.0, *) {
            content.handGestureShortcut(.primaryAction, isEnabled: ligado)
        } else {
            content
        }
    }
}

#if FOTOS
/// As telas do teste (scripts/relogio-fotos.sh): o caso vem na variável FOTO.
private struct TelaDeFoto: View {
    @EnvironmentObject private var treino: Treino
    private let caso = ProcessInfo.processInfo.environment["FOTO"] ?? "descanso"

    var body: some View {
        Group {
            if caso == "lista" { ListaDoTreino() } else { TelaDoTreino() }
        }
        .onAppear { treino.posarParaFoto(caso) }
    }
}
#endif
