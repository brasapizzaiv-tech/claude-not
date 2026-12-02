import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(AppIntents)
import AppIntents
#endif

// O que a Live Activity do treino mostra (tela bloqueada e Dynamic Island),
// e o botão "Volta" que funciona com o iPhone bloqueado.
//
// Este arquivo entra nos DOIS alvos: no app (TreinoAoVivoPlugin.swift, que
// liga, atualiza e desliga) e na extensão TreinoAoVivo (que desenha). Os dois
// lados precisam do mesmo tipo, senão o iPhone não casa um com o outro.
// Quem põe o arquivo nos alvos é scripts/treino-ao-vivo-ios.rb (no build).
//
// Do jeito do cronômetro do iPhone (pedido do Rafael, 02/12/2026): o tempo
// TOTAL do treino grande, e embaixo a VOLTA — o descanso desde a última
// série — contando do zero a cada volta nova. Volta nova = tocar em "Volta"
// na tela bloqueada, marcar uma série/exercício no app ou disparar o
// cronômetro de descanso no app.

#if canImport(ActivityKit)
@available(iOS 16.1, *)
struct TreinoAtributos: ActivityAttributes {
    /// O que muda durante o treino (cada exercício marcado, cada volta).
    public struct ContentState: Codable, Hashable {
        var feitos: Int
        var total: Int
        /// O exercício da vez (o primeiro que falta), ou nada.
        var atual: String?
        /// Quando o descanso prescrito (disparado no app) acaba; nada = sem.
        var fimDescanso: Date?
        /// Número da volta (1 no começo do treino).
        var volta: Int
        /// Desde quando a volta atual conta.
        var voltaInicio: Date
    }

    /// O treino aberto no TeimoFit: reabrir o app não cria outra atividade.
    var sessaoId: String
    /// "Treino A".
    var nome: String
    /// O relógio do treino conta a partir daqui, sozinho, sem o app.
    var inicio: Date
}

/// Começa uma volta nova em toda atividade de treino ligada.
@available(iOS 16.2, *)
enum TreinoAoVivo {
    static func novaVolta() async {
        for atividade in Activity<TreinoAtributos>.activities {
            var estado = atividade.content.state
            estado.volta += 1
            estado.voltaInicio = Date()
            await atividade.update(ActivityContent(state: estado, staleDate: nil))
        }
    }
}
#endif

#if canImport(AppIntents) && canImport(ActivityKit)
/// O botão "Volta" da tela bloqueada / Dynamic Island (iOS 17+): o iPhone
/// roda isto dentro do app, sem desbloquear.
@available(iOS 17.0, *)
struct NovaVoltaIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Nova volta"

    init() {}

    func perform() async throws -> some IntentResult {
        await TreinoAoVivo.novaVolta()
        return .result()
    }
}
#endif
