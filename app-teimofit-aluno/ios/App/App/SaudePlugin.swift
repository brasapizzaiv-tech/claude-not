import Foundation
import UIKit
import Capacitor
import HealthKit

// SAÚDE (03/12/2026) — o treino do TeimoFit no app Saúde do iPhone
//
// Pedido do Rafael: aproveitar o que o relógio grava. Quando o aluno toca em
// Finalizar, o treino entra no Saúde como "Musculação" (início, fim e
// duração) e a tela do treino concluído mostra os batimentos e as calorias
// que o relógio gravou naquele período.
//
// A tela do treino (que vem do site) chama pela ponte do Capacitor —
// src/lib/saude.ts no plataforma-treinos:
//
//   estado()   { disponivel, ligado, motivo? } — não pergunta nada ao aluno.
//              `ligado` = o aluno já deixou o TeimoFit gravar treinos.
//   ligar()    mostra a pergunta do iPhone (gravar treinos; ler batimentos,
//              calorias e treinos). Só na hora em que o aluno toca no botão,
//              com a explicação na tela antes. { ok } = pode gravar.
//   salvarTreino({ sessaoId, nome, inicio, fim })   (inicio/fim em ms)
//              grava o treino e lê batimentos/calorias do período:
//              { ok, gravado, jaTinha?, frequenciaMedia?, frequenciaMaxima?, calorias? }
//              Se o relógio já gravou um treino nesse horário (o aluno ligou
//              "Musculação" no Apple Watch), NÃO grava outro por cima
//              (jaTinha: "relogio") — só lê os números. O mesmo treino do
//              TeimoFit nunca é gravado duas vezes (jaTinha: "teimofit").
//   abrir()    abre o app Saúde.
//
// O iPhone não conta ao app se o aluno deixou LER (privacidade da Apple):
// sem permissão de leitura os números só não aparecem.
//
// Registrado em MainViewController.swift; entra no projeto pelo
// scripts/saude-ios.rb. A permissão (com.apple.developer.healthkit) e o
// perfil com HealthKit vêm do passo "Saúde" do workflow.
@objc(SaudePlugin)
public class SaudePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SaudePlugin"
    public let jsName = "Saude"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "estado", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ligar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "salvarTreino", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "abrir", returnType: CAPPluginReturnPromise),
    ]

    private let loja = HKHealthStore()
    /// Os treinos do TeimoFit já gravados (pelo id da sessão), pra não gravar
    /// o mesmo duas vezes se o aluno tocar em Finalizar de novo.
    private let chaveGravados = "saude.treinosGravados"

    private var gravar: Set<HKSampleType> { [HKObjectType.workoutType()] }
    private var ler: Set<HKObjectType> {
        var s: Set<HKObjectType> = [HKObjectType.workoutType()]
        if let t = HKObjectType.quantityType(forIdentifier: .heartRate) { s.insert(t) }
        if let t = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) { s.insert(t) }
        return s
    }

    private func numero(_ call: CAPPluginCall, _ chave: String) -> Double? {
        return (call.options[chave] as? NSNumber)?.doubleValue
    }

    private func podeGravar() -> Bool {
        return loja.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized
    }

    @objc func estado(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["disponivel": false, "ligado": false, "motivo": "sem-suporte"])
            return
        }
        call.resolve(["disponivel": true, "ligado": podeGravar()])
    }

    @objc func ligar(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["ok": false, "motivo": "sem-suporte"])
            return
        }
        loja.requestAuthorization(toShare: gravar, read: ler) { [weak self] _, erro in
            guard let self = self else { return }
            if let erro = erro {
                // Sem a permissão do HealthKit no app (build sem o perfil),
                // por exemplo: a tela só não oferece de novo.
                call.resolve(["ok": false, "motivo": "erro", "mensagem": erro.localizedDescription])
                return
            }
            call.resolve(["ok": self.podeGravar()])
        }
    }

    @objc func abrir(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // Sem canOpenURL (exigiria declarar o esquema no Info.plist): o
            // open já diz se abriu.
            guard let url = URL(string: "x-apple-health://") else {
                call.resolve(["ok": false])
                return
            }
            UIApplication.shared.open(url, options: [:]) { abriu in
                call.resolve(["ok": abriu])
            }
        }
    }

    @objc func salvarTreino(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["ok": false, "motivo": "sem-suporte"])
            return
        }
        guard let sessaoId = call.getString("sessaoId"), !sessaoId.isEmpty,
              let ini = numero(call, "inicio"), let fimMs = numero(call, "fim") else {
            call.reject("faltou sessaoId, inicio ou fim")
            return
        }
        let inicio = Date(timeIntervalSince1970: ini / 1000)
        var fim = Date(timeIntervalSince1970: fimMs / 1000)
        if fim <= inicio { fim = inicio.addingTimeInterval(60) }
        let nome = call.getString("nome") ?? "Treino"

        Task {
            var r: [String: Any] = ["ok": true, "gravado": false]
            // 1) Os números do relógio no período (sem permissão de ler,
            //    voltam vazios — o iPhone não diz que foi negado).
            if let bpm = await frequencia(inicio, fim) {
                r["frequenciaMedia"] = Int(bpm.0.rounded())
                r["frequenciaMaxima"] = Int(bpm.1.rounded())
            }
            if let kcal = await calorias(inicio, fim), kcal >= 1 {
                r["calorias"] = Int(kcal.rounded())
            }

            // 2) O treino. Nunca duas vezes o mesmo, nem por cima do relógio.
            var gravados = UserDefaults.standard.stringArray(forKey: chaveGravados) ?? []
            if gravados.contains(sessaoId) {
                r["jaTinha"] = "teimofit"
            } else if await temTreinoDeOutroApp(inicio, fim) {
                r["jaTinha"] = "relogio"
            } else if !podeGravar() {
                r["ok"] = false
                r["motivo"] = "sem-permissao"
            } else {
                do {
                    try await gravarTreino(sessaoId: sessaoId, nome: nome, inicio: inicio, fim: fim)
                    r["gravado"] = true
                    gravados.append(sessaoId)
                    UserDefaults.standard.set(Array(gravados.suffix(200)), forKey: chaveGravados)
                } catch {
                    r["ok"] = false
                    r["motivo"] = "erro"
                    r["mensagem"] = error.localizedDescription
                }
            }
            call.resolve(r)
        }
    }

    // ------------------------------------------------------------------

    private func gravarTreino(sessaoId: String, nome: String, inicio: Date, fim: Date) async throws {
        let config = HKWorkoutConfiguration()
        config.activityType = .traditionalStrengthTraining
        config.locationType = .indoor
        let construtor = HKWorkoutBuilder(healthStore: loja, configuration: config, device: .local())
        let metadados: [String: Any] = [
            HKMetadataKeyExternalUUID: sessaoId,
            HKMetadataKeyWorkoutBrandName: "TeimoFit",
            HKMetadataKeyIndoorWorkout: true,
            "TeimoFitTreino": nome,
        ]
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
            construtor.beginCollection(withStart: inicio) { ok, erro in
                if let erro = erro { c.resume(throwing: erro) } else if !ok { c.resume(throwing: SaudeErro.naoGravou) } else { c.resume() }
            }
        }
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
            construtor.addMetadata(metadados) { _, erro in
                if let erro = erro { c.resume(throwing: erro) } else { c.resume() }
            }
        }
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
            construtor.endCollection(withEnd: fim) { ok, erro in
                if let erro = erro { c.resume(throwing: erro) } else if !ok { c.resume(throwing: SaudeErro.naoGravou) } else { c.resume() }
            }
        }
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
            construtor.finishWorkout { treino, erro in
                if let erro = erro { c.resume(throwing: erro) } else if treino == nil { c.resume(throwing: SaudeErro.naoGravou) } else { c.resume() }
            }
        }
    }

    /// Um treino de OUTRO app (o Apple Watch, o Fitness) que cruza com este
    /// horário em pelo menos metade do treino do TeimoFit.
    private func temTreinoDeOutroApp(_ inicio: Date, _ fim: Date) async -> Bool {
        let filtro = HKQuery.predicateForSamples(withStart: inicio, end: fim, options: [])
        let treinos: [HKWorkout] = await withCheckedContinuation { c in
            let q = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: filtro, limit: 20, sortDescriptors: nil) { _, amostras, _ in
                c.resume(returning: (amostras as? [HKWorkout]) ?? [])
            }
            loja.execute(q)
        }
        let nosso = Bundle.main.bundleIdentifier ?? ""
        let duracao = fim.timeIntervalSince(inicio)
        return treinos.contains { t in
            guard t.sourceRevision.source.bundleIdentifier != nosso else { return false }
            let cruza = min(t.endDate, fim).timeIntervalSince(max(t.startDate, inicio))
            return cruza >= duracao * 0.5
        }
    }

    private func frequencia(_ inicio: Date, _ fim: Date) async -> (Double, Double)? {
        guard let tipo = HKObjectType.quantityType(forIdentifier: .heartRate) else { return nil }
        let filtro = HKQuery.predicateForSamples(withStart: inicio, end: fim, options: [])
        let bpm = HKUnit.count().unitDivided(by: .minute())
        return await withCheckedContinuation { c in
            let q = HKStatisticsQuery(quantityType: tipo, quantitySamplePredicate: filtro, options: [.discreteAverage, .discreteMax]) { _, est, _ in
                guard let media = est?.averageQuantity()?.doubleValue(for: bpm),
                      let maxima = est?.maximumQuantity()?.doubleValue(for: bpm) else {
                    c.resume(returning: nil)
                    return
                }
                c.resume(returning: (media, maxima))
            }
            loja.execute(q)
        }
    }

    private func calorias(_ inicio: Date, _ fim: Date) async -> Double? {
        guard let tipo = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) else { return nil }
        let filtro = HKQuery.predicateForSamples(withStart: inicio, end: fim, options: [])
        return await withCheckedContinuation { c in
            let q = HKStatisticsQuery(quantityType: tipo, quantitySamplePredicate: filtro, options: .cumulativeSum) { _, est, _ in
                c.resume(returning: est?.sumQuantity()?.doubleValue(for: .kilocalorie()))
            }
            loja.execute(q)
        }
    }
}

enum SaudeErro: Error {
    case naoGravou
}
