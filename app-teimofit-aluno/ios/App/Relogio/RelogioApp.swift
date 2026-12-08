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

// A tela do treino no relógio (3ª versão, fotos do Rafael de 03/12): TUDO NO
// MESMO LUGAR em todo exercício — o nome tem sempre o espaço de duas linhas
// (a letra diminui se precisar), a linha da série tem uma, e o descanso, o
// total e a linha de baixo não pulam. Embaixo, os botões: "Descanso" (à
// esquerda) e "Próxima série" (à direita, também o toque duplo); no
// aeróbico, "Iniciar"/"Terminar" a esteira. Na troca de máquina (08/12),
// o nome é o do PRÓXIMO exercício e o botão da direita vira ▶ "Começar".
struct TelaDoTreino: View {
    @EnvironmentObject private var treino: Treino
    @Environment(\.isLuminanceReduced) private var pulsoBaixo

    var body: some View {
        if let e = treino.estado {
            NavigationStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(nomeNaTela(e))
                        .font(.system(size: 15, weight: .semibold))
                        .lineLimit(2)
                        .minimumScaleFactor(0.65)
                        .frame(maxWidth: .infinity, minHeight: 38, maxHeight: 38, alignment: .topLeading)
                    Text(linhaDaSerie(e))
                        .font(.system(size: 12))
                        .foregroundColor(apoio)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .frame(height: 15, alignment: .leading)

                    // Os números são desenhados aqui, de segundo em segundo:
                    // o estilo de timer do sistema vira "<1 minuto" com o
                    // pulso baixo.
                    TimelineView(.periodic(from: .now, by: 1)) { contexto in
                        Numeros(estado: e, agora: contexto.date, pulsoBaixo: pulsoBaixo,
                                batimentos: treino.batimentos, calorias: treino.calorias,
                                esteira: e.aerobico ? treino.esteira : nil,
                                distancia: treino.distancia,
                                feito: treino.exercicioFeitoAqui(e),
                                troca: treino.troca != nil)
                    }

                    Text(linhaDeBaixo(e))
                        .font(.system(size: 11))
                        .foregroundColor(apoio)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .frame(height: 14, alignment: .leading)
                    Spacer(minLength: 0)
                }
                .toolbar {
                    ToolbarItemGroup(placement: .bottomBar) {
                        if e.aerobico {
                            Spacer()
                            if treino.esteira == nil {
                                Button { treino.iniciarEsteira() } label: {
                                    Image(systemName: "play.fill")
                                }
                                .tint(verde)
                                .accessibilityLabel("Iniciar a esteira")
                                .modifier(ToqueDuplo())
                            } else {
                                Button { treino.terminarEsteira() } label: {
                                    Image(systemName: "stop.fill")
                                }
                                .tint(.red)
                                .accessibilityLabel("Terminar a esteira")
                                .modifier(ToqueDuplo())
                            }
                        } else {
                            Button { treino.descanso() } label: {
                                Image(systemName: "timer")
                            }
                            .accessibilityLabel("Começar o descanso")
                            Spacer()
                            if treino.troca != nil {
                                Button { treino.comecarProximo() } label: {
                                    Image(systemName: "play.fill")
                                }
                                .tint(verde)
                                .accessibilityLabel("Começar o próximo exercício")
                                .modifier(ToqueDuplo())
                            } else {
                                Button { treino.proximaSerie() } label: {
                                    Image(systemName: "checkmark")
                                }
                                .tint(verde)
                                .disabled(treino.exercicioFeitoAqui(e) || e.plano.isEmpty)
                                .accessibilityLabel("Próxima série")
                                .modifier(ToqueDuplo())
                            }
                        }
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

    /// O exercício da vez; na troca, o próximo (com o iPhone bloqueado ele
    /// ainda não mandou o próximo: aí o nome vem do "Depois").
    private func nomeNaTela(_ e: EstadoDoTreino) -> String {
        if let t = treino.troca {
            let proximo = e.exercicioId == t.exercicioId ? e.proximo : e.atual
            return proximo ?? e.nome
        }
        return e.atual ?? e.nome
    }

    /// "Série 2 de 3 · 2x10 · 7 kg"; na troca, "A seguir · Série 1 de 3 · ...".
    private func linhaDaSerie(_ e: EstadoDoTreino) -> String {
        if let t = treino.troca {
            if e.exercicioId == t.exercicioId { return "A seguir · vá para a máquina" }
            return "A seguir · " + linhaDoExercicio(e)
        }
        return linhaDoExercicio(e)
    }

    /// A série da vez, com o que foi feito aqui.
    private func linhaDoExercicio(_ e: EstadoDoTreino) -> String {
        if e.aerobico { return e.serieTexto ?? "Aeróbico" }
        if treino.exercicioFeitoAqui(e) { return "Todas as séries feitas" }
        if let p = treino.posDaVez(e), p < e.plano.count {
            let texto = e.plano[p].texto
            let serie = "Série \(p + 1) de \(e.plano.count)"
            return texto.isEmpty ? serie : serie + " · " + texto
        }
        var partes: [String] = []
        if let s = e.serie, let n = e.series { partes.append("Série \(s) de \(n)") }
        if let t = e.serieTexto { partes.append(t) }
        return partes.isEmpty ? "\(e.feitos) de \(e.total) exercícios" : partes.joined(separator: " · ")
    }

    /// "Exercício 9 de 12 · Depois: Remada".
    private func linhaDeBaixo(_ e: EstadoDoTreino) -> String {
        if let t = treino.troca, !t.nome.isEmpty { return "Feito: " + t.nome }
        let n = "Exercício \(min(e.feitos + 1, max(e.total, 1))) de \(e.total)"
        if let proximo = e.proximo { return n + " · Depois: " + proximo }
        return n
    }
}

/// O descanso (ou a esteira) grande, o total, batimentos e calorias.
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

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(rotulo)
                .font(.system(size: 10, weight: .semibold))
                .foregroundColor(apoio)
                .lineLimit(1)
                .frame(height: 13, alignment: .leading)
            Text(grande)
                .font(.system(size: 38, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundColor(pulsoBaixo ? verde.opacity(0.6) : verde)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(height: 44, alignment: .leading)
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
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(height: 16, alignment: .leading)
        }
    }

    private var rotulo: String {
        if estado.aerobico {
            guard let est = esteira else { return "TOQUE EM ▶ PARA COMEÇAR" }
            let km = max(0, distancia - est.distanciaAntes) / 1000
            return "ESTEIRA · " + String(format: "%.2f km", km).replacingOccurrences(of: ".", with: ",")
        }
        if troca {
            guard let fim = estado.fimDescanso else { return "TROCA DE MÁQUINA" }
            return fim > agora ? "DESCANSO · TROCA DE MÁQUINA" : "HORA DE COMEÇAR"
        }
        if let fim = estado.fimDescanso {
            if fim > agora { return "DESCANSO · VOLTA \(estado.volta)" }
            return feito ? "EXERCÍCIO FEITO" : "HORA DA PRÓXIMA SÉRIE"
        }
        return feito ? "EXERCÍCIO FEITO" : "VOLTA \(estado.volta)"
    }

    /// O descanso para trás; acabado, o tempo passado dele; sem descanso, a
    /// volta. Na esteira, o tempo desde o "Iniciar".
    private var grande: String {
        if estado.aerobico {
            guard let est = esteira else { return "0:00" }
            return relogio(agora.timeIntervalSince(est.inicio))
        }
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

/// O toque duplo (watchOS 11+) aperta o botão principal; antes disso, nada.
private struct ToqueDuplo: ViewModifier {
    func body(content: Content) -> some View {
        if #available(watchOS 11.0, *) {
            content.handGestureShortcut(.primaryAction)
        } else {
            content
        }
    }
}
