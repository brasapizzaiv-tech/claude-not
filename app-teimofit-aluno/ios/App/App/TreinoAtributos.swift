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
// Pedido do Rafael (03/12/2026, sobre a 1ª versão): EM CIMA e grande a VOLTA,
// contando para trás o DESCANSO PROGRAMADO do exercício; EMBAIXO o tempo
// total do treino. Volta nova = tocar em "Volta" na tela bloqueada, marcar
// uma série/exercício no app ou disparar o cronômetro de descanso no app.
// Sem descanso programado, a volta conta para a frente (como o cronômetro).

#if canImport(ActivityKit)
@available(iOS 16.1, *)
struct TreinoAtributos: ActivityAttributes {
    /// O que muda durante o treino (cada exercício marcado, cada volta).
    public struct ContentState: Codable, Hashable {
        var feitos: Int
        var total: Int
        /// O exercício da vez (o primeiro que falta), ou nada.
        var atual: String?
        /// A série da vez nesse exercício ("série 2 de 4"), quando ele tem
        /// séries por linha. Aparece no relógio (pedido do Rafael, 03/12/2026).
        var serie: Int?
        var series: Int?
        /// O descanso programado do exercício da vez, em segundos (o botão
        /// "Volta" da tela bloqueada usa este).
        var descansoSeg: Int?
        /// Número da volta (1 no começo do treino).
        var volta: Int
        /// Desde quando a volta atual conta.
        var voltaInicio: Date
        /// Quando o descanso desta volta acaba; nada = volta sem descanso.
        var fimDescanso: Date?
    }

    /// O treino aberto no TeimoFit: reabrir o app não cria outra atividade.
    var sessaoId: String
    /// "Treino A" (ou "Ana · Treino A" no app do professor).
    var nome: String
    /// O relógio do treino conta a partir daqui, sozinho, sem o app.
    var inicio: Date
}

@available(iOS 16.2, *)
enum TreinoAoVivo {
    /// Avisado a cada volta nova (o app do iPhone repassa ao relógio).
    /// Na extensão fica nulo.
    static var depoisDaVolta: ((Int, Date, Date?) -> Void)?

    /// Começa uma volta nova em toda atividade de treino ligada: o descanso
    /// passa a contar para trás. `descansoSeg` nulo = o do exercício da vez.
    static func novaVolta(descansoSeg: Int? = nil) async {
        let agora = Date()
        for atividade in Activity<TreinoAtributos>.activities {
            var estado = atividade.content.state
            estado.volta += 1
            estado.voltaInicio = agora
            let seg = descansoSeg ?? estado.descansoSeg ?? 0
            estado.fimDescanso = seg > 0 ? agora.addingTimeInterval(TimeInterval(seg)) : nil
            // "Vencida" quando o descanso acaba: o iPhone redesenha sozinho
            // e a tela passa a dizer que é hora da próxima série.
            await atividade.update(ActivityContent(state: estado, staleDate: estado.fimDescanso))
            depoisDaVolta?(estado.volta, estado.voltaInicio, estado.fimDescanso)
        }
    }

    /// O que o relógio fez, na tela bloqueada, sem esperar a tela do treino
    /// acordar (16/12/2026).
    static func mudar(sessaoId: String, _ ajuste: (inout TreinoAtributos.ContentState) -> Void) async {
        for atividade in Activity<TreinoAtributos>.activities where atividade.attributes.sessaoId == sessaoId {
            var estado = atividade.content.state
            ajuste(&estado)
            await atividade.update(ActivityContent(state: estado, staleDate: estado.fimDescanso))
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
