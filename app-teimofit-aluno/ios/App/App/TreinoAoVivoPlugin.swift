import Foundation
import UIKit
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

// TREINO AO VIVO (02/12/2026)
//
// A tela do treino (que vem do site) chama este plugin pela ponte do
// Capacitor — src/lib/treino-ao-vivo.ts no plataforma-treinos:
//
//   mostrar({ sessaoId, nome, inicio, feitos, total, atual, descansoSeg, serie, series })
//     liga a Live Activity do treino (tela bloqueada + Dynamic Island) ou
//     atualiza a que já está ligada. `inicio` em milissegundos; descansoSeg =
//     descanso programado do exercício da vez. A volta em andamento é mantida
//     (ela é do iPhone: o botão "Volta" da tela bloqueada mexe nela sem passar
//     pelo site). O fimDescanso que o site antigo mandava é ignorado.
//   volta({ descansoSeg })  começa uma volta nova (marcou série, disparou o
//     descanso): o descanso conta para trás. Sem descansoSeg, o da vez.
//   encerrar()            desliga (Finalizar ou jogar o treino fora).
//   telaAcesa({ ligada }) não deixa o iPhone apagar a tela sozinho no treino.
//
// Os relógios (total e volta) andam sozinhos na tela bloqueada: o iPhone
// conta a partir das datas, sem o app acordado.
// iPhone antes do iOS 18: `mostrar` responde { ok: false } e nada aparece
// (a tela acesa vale em qualquer versão).
// O botão "Volta" na tela bloqueada é do iOS 17 em diante.
//
// Registrado em MainViewController.swift; entra no projeto pelo
// scripts/treino-ao-vivo-ios.rb.
@objc(TreinoAoVivoPlugin)
public class TreinoAoVivoPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TreinoAoVivoPlugin"
    public let jsName = "TreinoAoVivo"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "mostrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "volta", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "encerrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "telaAcesa", returnType: CAPPluginReturnPromise),
    ]

    /// Número que vem do JavaScript (o JSON pode trazer inteiro ou decimal).
    private func numero(_ call: CAPPluginCall, _ chave: String) -> Double? {
        return (call.options[chave] as? NSNumber)?.doubleValue
    }

    @objc func telaAcesa(_ call: CAPPluginCall) {
        let ligada = call.getBool("ligada") ?? true
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = ligada
            call.resolve()
        }
    }

    @objc func mostrar(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        // O desenho (extensão TreinoAoVivo) é do iOS 18 em diante (03/12/2026).
        guard #available(iOS 18.0, *) else {
            call.resolve(["ok": false, "motivo": "ios-antigo"])
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            // O aluno desligou "Atividades ao Vivo" nos Ajustes do app.
            call.resolve(["ok": false, "motivo": "desligado"])
            return
        }
        guard let sessaoId = call.getString("sessaoId"), !sessaoId.isEmpty else {
            call.reject("faltou o sessaoId")
            return
        }
        let nome = call.getString("nome") ?? "Treino"
        let inicio = Date(timeIntervalSince1970: (numero(call, "inicio") ?? Date().timeIntervalSince1970 * 1000) / 1000)
        let atual = call.getString("atual")
        let descanso = numero(call, "descansoSeg").map { Int($0) }
        let serie = numero(call, "serie").map { Int($0) }
        let series = numero(call, "series").map { Int($0) }
        let estado = TreinoAtributos.ContentState(
            feitos: Int(numero(call, "feitos") ?? 0),
            total: Int(numero(call, "total") ?? 0),
            atual: (atual?.isEmpty ?? true) ? nil : atual,
            serie: (series ?? 0) > 0 ? serie : nil,
            series: (series ?? 0) > 0 ? series : nil,
            descansoSeg: (descanso ?? 0) > 0 ? descanso : nil,
            volta: 1,
            voltaInicio: inicio,
            fimDescanso: nil
        )
        Task {
            do {
                try await TreinoAoVivoPlugin.aplicar(sessaoId: sessaoId, nome: nome, inicio: inicio, estado: estado)
                call.resolve(["ok": true])
            } catch {
                call.resolve(["ok": false, "motivo": error.localizedDescription])
            }
        }
        #else
        call.resolve(["ok": false, "motivo": "sem-activitykit"])
        #endif
    }

    @objc func volta(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let seg = numero(call, "descansoSeg").map { Int($0) }
            Task {
                await TreinoAoVivo.novaVolta(descansoSeg: seg)
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }

    @objc func encerrar(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task {
                for atividade in Activity<TreinoAtributos>.activities {
                    await atividade.end(nil, dismissalPolicy: .immediate)
                }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }

    #if canImport(ActivityKit)
    /// Atualiza a atividade deste treino ou liga uma nova. Sobra de outro
    /// treino (app fechado no meio, treino jogado fora em outro aparelho) é
    /// desligada: só existe um treino ao vivo por vez.
    @available(iOS 16.2, *)
    private static func aplicar(sessaoId: String, nome: String, inicio: Date, estado novo: TreinoAtributos.ContentState) async throws {
        var achou = false
        for atividade in Activity<TreinoAtributos>.activities {
            let viva = atividade.activityState == .active || atividade.activityState == .stale
            if !achou && viva && atividade.attributes.sessaoId == sessaoId {
                // A volta é do iPhone: o site não sabe do botão da tela bloqueada.
                var estado = novo
                estado.volta = atividade.content.state.volta
                estado.voltaInicio = atividade.content.state.voltaInicio
                estado.fimDescanso = atividade.content.state.fimDescanso
                await atividade.update(ActivityContent(state: estado, staleDate: estado.fimDescanso))
                achou = true
            } else {
                await atividade.end(nil, dismissalPolicy: .immediate)
            }
        }
        if !achou {
            // Volta 1 começa junto com o treino.
            _ = try Activity.request(
                attributes: TreinoAtributos(sessaoId: sessaoId, nome: nome, inicio: inicio),
                content: ActivityContent(state: novo, staleDate: nil),
                pushType: nil
            )
        }
    }
    #endif
}
