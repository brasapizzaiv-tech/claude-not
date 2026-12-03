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

// A tela do treino no relógio (2ª versão, depois da foto do Rafael de 03/12):
// tudo o que importa numa tela só, sem rolar — o exercício e a série (com
// repetições e carga), o descanso grande, o total, batimentos e calorias — e
// o botão Descanso no canto de baixo, sempre à vista. Rolando: o exercício
// de quantos e o próximo.
struct TelaDoTreino: View {
    @EnvironmentObject private var treino: Treino
    @Environment(\.isLuminanceReduced) private var pulsoBaixo

    var body: some View {
        if let e = treino.estado {
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(e.atual ?? e.nome)
                            .font(.system(size: 15, weight: .semibold))
                            .lineLimit(2)
                            .minimumScaleFactor(0.75)
                        Text(linhaDaSerie(e))
                            .font(.system(size: 12))
                            .foregroundColor(apoio)
                            .lineLimit(2)

                        // Os números são desenhados aqui, de segundo em
                        // segundo: o estilo de timer do sistema vira
                        // "<1 minuto" com o pulso baixo.
                        TimelineView(.periodic(from: .now, by: 1)) { contexto in
                            Numeros(estado: e, agora: contexto.date, pulsoBaixo: pulsoBaixo,
                                    batimentos: treino.batimentos, calorias: treino.calorias)
                        }

                        VStack(alignment: .leading, spacing: 2) {
                            Text("Exercício \(min(e.feitos + 1, max(e.total, 1))) de \(e.total)")
                            if let proximo = e.proximo {
                                Text("Depois: \(proximo)").lineLimit(2)
                            }
                        }
                        .font(.system(size: 12))
                        .foregroundColor(apoio)
                        .padding(.top, 6)
                    }
                }
                .toolbar {
                    // O botão Descanso no canto de baixo: sempre à vista.
                    ToolbarItemGroup(placement: .bottomBar) {
                        Spacer()
                        Button {
                            treino.descanso()
                        } label: {
                            Image(systemName: "timer")
                        }
                        .tint(verde)
                        .accessibilityLabel("Começar o descanso")
                        .modifier(ToqueDuplo())
                    }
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

    /// "Série 1 de 2 · 2x10 · 7 kg" (sem séries por linha: o que tiver).
    private func linhaDaSerie(_ e: EstadoDoTreino) -> String {
        var partes: [String] = []
        if let s = e.serie, let n = e.series { partes.append("Série \(s) de \(n)") }
        if let t = e.serieTexto { partes.append(t) }
        if partes.isEmpty { partes.append("\(e.feitos) de \(e.total) exercícios") }
        return partes.joined(separator: " · ")
    }
}

/// O descanso grande, o total, batimentos e calorias (redesenha a cada segundo).
private struct Numeros: View {
    let estado: EstadoDoTreino
    let agora: Date
    let pulsoBaixo: Bool
    let batimentos: Int?
    let calorias: Int?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(rotulo)
                .font(.system(size: 10, weight: .semibold))
                .foregroundColor(apoio)
                .padding(.top, 2)
            Text(tempoDaVolta)
                .font(.system(size: 38, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundColor(pulsoBaixo ? verde.opacity(0.6) : verde)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            HStack(spacing: 8) {
                Text("TOTAL " + relogio(agora.timeIntervalSince(estado.inicio)))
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
        }
    }

    private var rotulo: String {
        if let fim = estado.fimDescanso {
            return fim > agora ? "DESCANSO · VOLTA \(estado.volta)" : "HORA DA PRÓXIMA SÉRIE"
        }
        return "VOLTA \(estado.volta)"
    }

    /// O descanso para trás; acabado, o tempo passado dele; sem descanso, a volta.
    private var tempoDaVolta: String {
        if let fim = estado.fimDescanso {
            let resta = fim.timeIntervalSince(agora)
            return resta > 0 ? relogio(resta.rounded(.up)) : "+" + relogio(-resta)
        }
        return relogio(agora.timeIntervalSince(estado.voltaInicio))
    }
}

/// 75 -> "1:15"; 3725 -> "1:02:05".
private func relogio(_ segundos: TimeInterval) -> String {
    let s = max(0, Int(segundos))
    let h = s / 3600, m = (s % 3600) / 60, r = s % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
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
