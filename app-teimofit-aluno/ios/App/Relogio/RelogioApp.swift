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
            TelaDoTreino()
                .environmentObject(treino)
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
private let apoio = Color.white.opacity(0.7)

struct TelaDoTreino: View {
    @EnvironmentObject private var treino: Treino
    @Environment(\.isLuminanceReduced) private var pulsoBaixo

    var body: some View {
        if let e = treino.estado {
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    Text(e.atual ?? e.nome)
                        .font(.headline)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                    if let s = e.serie, let n = e.series {
                        Text("Série \(s) de \(n)")
                            .font(.footnote)
                            .foregroundColor(apoio)
                    } else {
                        Text("\(e.feitos) de \(e.total) exercícios")
                            .font(.footnote)
                            .foregroundColor(apoio)
                    }

                    // Em cima e grande: o descanso (ou a volta).
                    TimelineView(.periodic(from: .now, by: 1)) { _ in
                        VStack(alignment: .leading, spacing: 0) {
                            Text(rotulo(e))
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundColor(apoio)
                            relogioDaVolta(e)
                                .font(.system(size: 40, weight: .semibold, design: .rounded))
                                .monospacedDigit()
                                .foregroundColor(pulsoBaixo ? verde.opacity(0.6) : verde)
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                        }
                    }

                    HStack(spacing: 6) {
                        Text("TOTAL")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundColor(apoio)
                        Text(e.inicio, style: .timer)
                            .font(.footnote.weight(.semibold))
                            .monospacedDigit()
                        Spacer(minLength: 0)
                        if let bpm = treino.batimentos {
                            Image(systemName: "heart.fill").foregroundColor(.red).font(.footnote)
                            Text("\(bpm)").font(.footnote.weight(.semibold)).monospacedDigit()
                        }
                    }

                    Button {
                        treino.descanso()
                    } label: {
                        Label("Descanso", systemImage: "timer")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                    }
                    .tint(verde)
                    .foregroundColor(.black)
                    .padding(.top, 4)
                    .modifier(ToqueDuplo())
                }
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

    private func rotulo(_ e: EstadoDoTreino) -> String {
        if let fim = e.fimDescanso {
            return fim > Date() ? "DESCANSO · VOLTA \(e.volta)" : "HORA DA PRÓXIMA SÉRIE"
        }
        return "VOLTA \(e.volta)"
    }

    @ViewBuilder
    private func relogioDaVolta(_ e: EstadoDoTreino) -> some View {
        if let fim = e.fimDescanso, fim > Date() {
            Text(timerInterval: Date()...fim, countsDown: true)
        } else if let fim = e.fimDescanso {
            Text(fim, style: .timer)
        } else {
            Text(e.voltaInicio, style: .timer)
        }
    }
}

/// O toque duplo (watchOS 11+) aperta o botão Descanso; antes disso, nada.
private struct ToqueDuplo: ViewModifier {
    func body(content: Content) -> some View {
        if #available(watchOS 11.0, *) {
            content.handGestureShortcut(.primaryAction)
        } else {
            content
        }
    }
}
