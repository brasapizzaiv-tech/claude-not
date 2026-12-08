import ActivityKit
import SwiftUI
import WidgetKit

// EXTENSÃO "TreinoAoVivo" — desenha a Live Activity do treino.
//
// Pedido do Rafael (03/12/2026): EM CIMA e grande a VOLTA, contando para trás
// o descanso programado do exercício; EMBAIXO o tempo total do treino.
//
//   tela bloqueada:  [haltere] Treino A · 5 de 9 exercícios
//                    DESCANSO · DEPOIS SÉRIE 2 DE 3       ( Descanso )
//                    0:45                 ← o descanso, para trás
//                    TOTAL 32:10
//                    ▓▓▓▓▓▓▓▓▓▓░░░░░░░░
//
//   - acabou o descanso: "HORA DA PRÓXIMA SÉRIE" e o tempo passado dele;
//   - exercício sem descanso programado: a volta conta para a frente;
//   - o botão "Descanso" (iOS 17+) começa uma volta nova sem desbloquear.
//   - desde 08/12/2026 o rótulo diz a SÉRIE ("SÉRIE 2 DE 3"), não "VOLTA 2".
//
//   Dynamic Island:  fechada = haltere + a volta (descanso) contando;
//                    aberta (toque longo) = volta, total e o botão.
//
//   Apple Watch (iOS 18 / watchOS 11+, pedido do Rafael 03/12/2026): desenho
//   próprio no Smart Stack — exercício e "série 2 de 4", o descanso grande
//   contando para trás, o total embaixo e o botão "Descanso" (o mesmo
//   NovaVoltaIntent, roda no iPhone sem abrir nada; é também o toque duplo).
//
// A extensão é do iOS 18 em diante (scripts/treino-ao-vivo-ios.rb): o desenho
// do relógio é do iOS 18, e o WidgetBundle não deixa escolher por versão.
//
// O app liga/atualiza pelo TreinoAoVivoPlugin.swift; os dados e o botão são
// o TreinoAtributos.swift (o mesmo arquivo entra nos dois alvos). Os relógios
// andam sozinhos: o iPhone conta a partir das datas, e no fim do descanso a
// atividade "vence" (staleDate) e o iPhone redesenha sozinho. Centésimos não
// dá — a tela bloqueada só redesenha de segundo em segundo.
// Cores da marca TeimoFit: fundo #0B0D0C e verde-limão #BEF264.

private let verde = Color(red: 0xBE / 255, green: 0xF2 / 255, blue: 0x64 / 255)
private let fundo = Color(red: 0x0B / 255, green: 0x0D / 255, blue: 0x0C / 255)
private let apoio = Color.white.opacity(0.72)

@main
struct TreinoAoVivoBundle: WidgetBundle {
    var body: some Widget {
        TreinoAoVivoWidget()
    }
}

/// Em que pé está a volta agora.
enum Fase {
    /// Descansando: conta para trás até `fim`.
    case descanso(fim: Date)
    /// O descanso acabou em `fim`: hora da próxima série (conta o tempo passado).
    case acabou(fim: Date)
    /// Exercício sem descanso programado: a volta conta para a frente.
    case livre(desde: Date)

    init(_ estado: TreinoAtributos.ContentState, vencida: Bool) {
        if let fim = estado.fimDescanso {
            self = (!vencida && fim > Date()) ? .descanso(fim: fim) : .acabou(fim: fim)
        } else {
            self = .livre(desde: estado.voltaInicio)
        }
    }

    /// "SÉRIE 2 DE 3" — no descanso, a série que vem depois dele. Era "VOLTA 2",
    /// que o aluno não entendia (Rafael, 08/12/2026): o que ele conta é a série.
    private static func serie(_ e: TreinoAtributos.ContentState) -> String? {
        guard let n = e.serie else { return nil }
        if let total = e.series { return "SÉRIE \(n) DE \(total)" }
        return "SÉRIE \(n)"
    }

    /// Para o relógio: cabe numa linha.
    func rotuloCurto(_ e: TreinoAtributos.ContentState) -> String {
        let s = Fase.serie(e)
        switch self {
        case .descanso: return s.map { "DESCANSO · \($0)" } ?? "DESCANSO"
        case .acabou: return s.map { "HORA DA \($0)" } ?? "HORA DA PRÓXIMA SÉRIE"
        case .livre: return s ?? "TEMPO DA SÉRIE"
        }
    }

    func rotulo(_ e: TreinoAtributos.ContentState) -> String {
        let s = Fase.serie(e)
        switch self {
        case .descanso: return s.map { "DESCANSO · DEPOIS \($0)" } ?? "DESCANSO"
        case .acabou: return s.map { "HORA DA \($0)" } ?? "HORA DA PRÓXIMA SÉRIE"
        case .livre: return s ?? "TEMPO DA SÉRIE"
        }
    }
}

/// O relógio da volta: para trás no descanso, para a frente fora dele.
struct RelogioDaVolta: View {
    let fase: Fase

    var body: some View {
        switch fase {
        case .descanso(let fim):
            Text(timerInterval: Date()...max(fim, Date()), countsDown: true)
        case .acabou(let fim):
            Text(fim, style: .timer)
        case .livre(let desde):
            Text(desde, style: .timer)
        }
    }
}

struct TreinoAoVivoWidget: Widget {
    var body: some WidgetConfiguration {
        TreinoAoVivoWidget.configuracao()
            // O desenho próprio do Apple Watch (família .small).
            .supplementalActivityFamilies([.small])
    }

    static func configuracao() -> some WidgetConfiguration {
        ActivityConfiguration(for: TreinoAtributos.self) { contexto in
            ConteudoDaAtividade(atributos: contexto.attributes, estado: contexto.state, vencida: contexto.isStale)
                .activityBackgroundTint(fundo)
                .activitySystemActionForegroundColor(verde)
        } dynamicIsland: { contexto in
            let fase = Fase(contexto.state, vencida: contexto.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(fase.rotulo(contexto.state))
                            .font(.caption2.weight(.semibold))
                            .foregroundColor(apoio)
                            .lineLimit(1)
                        RelogioDaVolta(fase: fase)
                            .font(.title2.weight(.bold))
                            .monospacedDigit()
                            .foregroundColor(verde)
                            .multilineTextAlignment(.leading)
                    }
                    .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("TOTAL")
                            .font(.caption2.weight(.semibold))
                            .foregroundColor(apoio)
                        Text(contexto.attributes.inicio, style: .timer)
                            .font(.headline)
                            .monospacedDigit()
                            .foregroundColor(.white)
                            .multilineTextAlignment(.trailing)
                    }
                    .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("\(contexto.attributes.nome) · \(contexto.state.feitos) de \(contexto.state.total)")
                                .font(.subheadline)
                                .foregroundColor(.white)
                                .lineLimit(1)
                            Barra(estado: contexto.state)
                        }
                        BotaoVolta(tamanho: 50)
                    }
                    .padding(.horizontal, 6)
                }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").foregroundColor(verde)
            } compactTrailing: {
                RelogioDaVolta(fase: fase)
                    .monospacedDigit()
                    .foregroundColor(verde)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 46)
            } minimal: {
                Image(systemName: "dumbbell.fill").foregroundColor(verde)
            }
            .keylineTint(verde)
        }
    }
}

/// Tela bloqueada do iPhone ou relógio: escolhe o desenho pelo tamanho.
struct ConteudoDaAtividade: View {
    let atributos: TreinoAtributos
    let estado: TreinoAtributos.ContentState
    let vencida: Bool

    var body: some View {
        if #available(iOS 18.0, *) {
            ConteudoPorFamilia(atributos: atributos, estado: estado, vencida: vencida)
        } else {
            TelaBloqueada(atributos: atributos, estado: estado, vencida: vencida)
        }
    }
}

@available(iOS 18.0, *)
struct ConteudoPorFamilia: View {
    let atributos: TreinoAtributos
    let estado: TreinoAtributos.ContentState
    let vencida: Bool
    @Environment(\.activityFamily) private var familia

    var body: some View {
        if familia == .small {
            Relogio(atributos: atributos, estado: estado, vencida: vencida)
        } else {
            TelaBloqueada(atributos: atributos, estado: estado, vencida: vencida)
        }
    }
}

/// O Apple Watch (Smart Stack): pouco espaço, letra grande no que importa.
///
///   Supino reto · série 2 de 4
///   DESCANSO · VOLTA 3
///   1:12                    ( Descanso )
///   TOTAL 32:10
@available(iOS 18.0, *)
struct Relogio: View {
    let atributos: TreinoAtributos
    let estado: TreinoAtributos.ContentState
    let vencida: Bool
    @Environment(\.isLuminanceReduced) private var pulsoBaixo

    var body: some View {
        let fase = Fase(estado, vencida: vencida)
        HStack(alignment: .center, spacing: 6) {
            VStack(alignment: .leading, spacing: 1) {
                Text(linhaDoExercicio)
                    .font(.caption2)
                    .foregroundColor(apoio)
                    .lineLimit(1)
                Text(fase.rotuloCurto(estado))
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundColor(apoio)
                    .lineLimit(1)
                RelogioDaVolta(fase: fase)
                    .font(.system(size: 30, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundColor(pulsoBaixo ? verde.opacity(0.7) : verde)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                HStack(spacing: 4) {
                    Text("TOTAL")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundColor(apoio)
                    Text(atributos.inicio, style: .timer)
                        .font(.caption2.weight(.semibold))
                        .monospacedDigit()
                        .foregroundColor(.white)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 0)
            Button(intent: NovaVoltaIntent()) {
                Image(systemName: "timer")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundColor(fundo)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(pulsoBaixo ? verde.opacity(0.6) : verde))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Começar o descanso")
            .handGestureShortcut(.primaryAction)
        }
        .padding(.horizontal, 2)
    }

    /// "Supino reto · série 2 de 4" (sem séries por linha: só o nome).
    private var linhaDoExercicio: String {
        let nome = estado.atual ?? atributos.nome
        if let serie = estado.serie, let series = estado.series {
            return "\(nome) · série \(serie) de \(series)"
        }
        return nome
    }
}

/// O que aparece na tela bloqueada.
struct TelaBloqueada: View {
    let atributos: TreinoAtributos
    let estado: TreinoAtributos.ContentState
    let vencida: Bool

    var body: some View {
        let fase = Fase(estado, vencida: vencida)
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Image(systemName: "dumbbell.fill").foregroundColor(verde)
                        Text("\(atributos.nome) · \(estado.feitos) de \(estado.total) exercícios")
                            .foregroundColor(apoio)
                            .lineLimit(1)
                    }
                    .font(.subheadline)

                    // Em cima e grande: a volta (o descanso, para trás).
                    Text(fase.rotulo(estado))
                        .font(.caption.weight(.semibold))
                        .foregroundColor(apoio)
                        .lineLimit(1)
                        .padding(.top, 4)
                    RelogioDaVolta(fase: fase)
                        .font(.system(size: 44, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(verde)
                        .multilineTextAlignment(.leading)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)

                    // Embaixo: o tempo total do treino.
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("TOTAL")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(apoio)
                        Text(atributos.inicio, style: .timer)
                            .font(.title3.weight(.semibold))
                            .monospacedDigit()
                            .foregroundColor(.white)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: 110, alignment: .leading)
                    }
                }
                Spacer(minLength: 0)
                BotaoVolta(tamanho: 64)
            }
            Barra(estado: estado)
        }
        .padding(16)
    }
}

/// A barra de exercícios feitos.
struct Barra: View {
    let estado: TreinoAtributos.ContentState

    var body: some View {
        ProgressView(value: Double(min(estado.feitos, max(estado.total, 1))), total: Double(max(estado.total, 1)))
            .tint(verde)
    }
}

/// O botão redondo "Descanso" (era "Volta" até 08/12/2026), como o do cronômetro do iPhone. Só existe do
/// iOS 17 em diante (antes, a tela bloqueada não tinha botão).
struct BotaoVolta: View {
    let tamanho: CGFloat

    var body: some View {
        if #available(iOS 17.0, *) {
            Button(intent: NovaVoltaIntent()) {
                Text("Descanso")
                    .font(.system(size: tamanho * 0.2, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .foregroundColor(.white)
                    .frame(width: tamanho, height: tamanho)
                    .background(Circle().fill(Color.white.opacity(0.2)))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Começar o descanso")
        }
    }
}
