import Foundation
#if canImport(ActivityKit)
import ActivityKit

// O que a Live Activity do treino mostra (tela bloqueada e Dynamic Island).
//
// Este arquivo entra nos DOIS alvos: no app (TreinoAoVivoPlugin.swift, que
// liga, atualiza e desliga) e na extensão TreinoAoVivo (que desenha). Os dois
// lados precisam do mesmo tipo, senão o iPhone não casa um com o outro.
// Quem põe o arquivo nos alvos é scripts/treino-ao-vivo-ios.rb (no build).
@available(iOS 16.1, *)
struct TreinoAtributos: ActivityAttributes {
    /// O que muda durante o treino (cada exercício marcado, cada descanso).
    public struct ContentState: Codable, Hashable {
        var feitos: Int
        var total: Int
        /// O exercício da vez (o primeiro que falta), ou nada.
        var atual: String?
        /// Quando o descanso disparado no app acaba; nada = sem descanso.
        var fimDescanso: Date?
    }

    /// O treino aberto no TeimoFit: reabrir o app não cria outra atividade.
    var sessaoId: String
    /// "Treino A".
    var nome: String
    /// O relógio do treino conta a partir daqui, sozinho, sem o app.
    var inicio: Date
}
#endif
