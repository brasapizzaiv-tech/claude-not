import ActivityKit
import SwiftUI
import WidgetKit

// EXTENSÃO "TreinoAoVivo" — desenha a Live Activity do treino:
//
//   tela bloqueada:  [haltere] Treino A                      32:10
//                    5 de 9 exercícios        Agora: Supino reto
//                    ▓▓▓▓▓▓▓▓▓▓░░░░░░░░
//                    (no descanso, "Agora: ..." vira "Descanso 0:45")
//
//   Dynamic Island:  fechada = haltere + "5/9" (ou o descanso contando);
//                    aberta (toque longo) = o mesmo da tela bloqueada.
//
// O app liga/atualiza pelo TreinoAoVivoPlugin.swift; os dados são o
// TreinoAtributos.swift (o mesmo arquivo entra nos dois alvos). Os relógios
// andam sozinhos: o iPhone conta a partir de `inicio` e de `fimDescanso`.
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
                    HStack(spacing: 6) {
                        Image(systemName: "dumbbell.fill").foregroundColor(verde)
                        Text(contexto.attributes.nome)
                            .font(.headline)
                            .foregroundColor(.white)
                            .lineLimit(1)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(contexto.attributes.inicio, style: .timer)
                        .font(.headline)
                        .monospacedDigit()
                        .foregroundColor(.white)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 90, alignment: .trailing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Progresso(estado: contexto.state)
                        .padding(.horizontal, 4)
                }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").foregroundColor(verde)
            } compactTrailing: {
                if let fim = contexto.state.fimDescanso, fim > Date() {
                    Text(timerInterval: Date()...fim, countsDown: true)
                        .monospacedDigit()
                        .foregroundColor(verde)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 46)
                } else {
                    Text("\(contexto.state.feitos)/\(contexto.state.total)")
                        .monospacedDigit()
                        .foregroundColor(.white)
                }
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
            HStack(alignment: .center, spacing: 8) {
                Image(systemName: "dumbbell.fill")
                    .foregroundColor(verde)
                Text(atributos.nome)
                    .font(.headline)
                    .foregroundColor(.white)
                    .lineLimit(1)
                Spacer(minLength: 8)
                Text(atributos.inicio, style: .timer)
                    .font(.title2.weight(.bold))
                    .monospacedDigit()
                    .foregroundColor(.white)
                    .multilineTextAlignment(.trailing)
                    .frame(maxWidth: 120, alignment: .trailing)
            }
            Progresso(estado: estado)
        }
        .padding(16)
    }
}

/// "5 de 9 exercícios", o exercício da vez (ou o descanso) e a barra.
struct Progresso: View {
    let estado: TreinoAtributos.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text("\(estado.feitos) de \(estado.total) exercícios")
                    .foregroundColor(.white)
                    .lineLimit(1)
                Spacer(minLength: 8)
                if let fim = estado.fimDescanso, fim > Date() {
                    Image(systemName: "timer").foregroundColor(verde)
                    Text("Descanso").foregroundColor(apoio)
                    Text(timerInterval: Date()...fim, countsDown: true)
                        .font(.headline)
                        .monospacedDigit()
                        .foregroundColor(verde)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 56, alignment: .trailing)
                } else if let atual = estado.atual {
                    Text("Agora: \(atual)")
                        .foregroundColor(apoio)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
            .font(.subheadline)
            ProgressView(value: Double(min(estado.feitos, max(estado.total, 1))), total: Double(max(estado.total, 1)))
                .tint(verde)
        }
    }
}
