import ActivityKit
import SwiftUI
import WidgetKit

// EXTENSÃO "TreinoAoVivo" — desenha a Live Activity do treino, do jeito do
// cronômetro do iPhone (pedido do Rafael, 02/12/2026):
//
//   tela bloqueada:  [haltere] Treino A · 5 de 9 exercícios
//                    32:10                                  ( Volta )
//                    VOLTA 4  0:45        descanso 0:45
//                    ▓▓▓▓▓▓▓▓▓▓░░░░░░░░
//
//   - 32:10 = tempo TOTAL do treino, grande;
//   - VOLTA = o descanso desde a última série, contando do zero a cada volta;
//   - "descanso" = o tempo prescrito contando para trás, se disparado no app;
//   - o botão "Volta" (iOS 17+) começa uma volta nova sem desbloquear.
//
//   Dynamic Island:  fechada = haltere + a volta contando;
//                    aberta (toque longo) = total, volta e o botão.
//
// O app liga/atualiza pelo TreinoAoVivoPlugin.swift; os dados e o botão são
// o TreinoAtributos.swift (o mesmo arquivo entra nos dois alvos). Os relógios
// andam sozinhos: o iPhone conta a partir das datas. Centésimos não dá — a
// tela bloqueada só redesenha de segundo em segundo.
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

struct TreinoAoVivoWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TreinoAtributos.self) { contexto in
            TelaBloqueada(atributos: contexto.attributes, estado: contexto.state)
                .activityBackgroundTint(fundo)
                .activitySystemActionForegroundColor(verde)
        } dynamicIsland: { contexto in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("VOLTA \(contexto.state.volta)")
                            .font(.caption2.weight(.semibold))
                            .foregroundColor(apoio)
                        Text(contexto.state.voltaInicio, style: .timer)
                            .font(.title3.weight(.semibold))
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
                            .font(.title3.weight(.semibold))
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
                Text(contexto.state.voltaInicio, style: .timer)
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

/// O que aparece na tela bloqueada.
struct TelaBloqueada: View {
    let atributos: TreinoAtributos
    let estado: TreinoAtributos.ContentState

    var body: some View {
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

                    // O tempo total, grande.
                    Text(atributos.inicio, style: .timer)
                        .font(.system(size: 44, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(.white)
                        .multilineTextAlignment(.leading)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)

                    // A volta (o descanso desde a última série).
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("VOLTA \(estado.volta)")
                            .font(.caption.weight(.semibold))
                            .foregroundColor(apoio)
                        Text(estado.voltaInicio, style: .timer)
                            .font(.title3.weight(.semibold))
                            .monospacedDigit()
                            .foregroundColor(verde)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: 90, alignment: .leading)
                        if let fim = estado.fimDescanso, fim > Date() {
                            Text("descanso")
                                .font(.caption)
                                .foregroundColor(apoio)
                            Text(timerInterval: Date()...fim, countsDown: true)
                                .font(.caption.weight(.semibold))
                                .monospacedDigit()
                                .foregroundColor(apoio)
                                .frame(maxWidth: 44, alignment: .leading)
                        }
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

/// O botão redondo "Volta", como o do cronômetro do iPhone. Só existe do
/// iOS 17 em diante (antes, a tela bloqueada não tinha botão).
struct BotaoVolta: View {
    let tamanho: CGFloat

    var body: some View {
        if #available(iOS 17.0, *) {
            Button(intent: NovaVoltaIntent()) {
                Text("Volta")
                    .font(.system(size: tamanho * 0.26, weight: .semibold))
                    .foregroundColor(.white)
                    .frame(width: tamanho, height: tamanho)
                    .background(Circle().fill(Color.white.opacity(0.2)))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Nova volta")
        }
    }
}
