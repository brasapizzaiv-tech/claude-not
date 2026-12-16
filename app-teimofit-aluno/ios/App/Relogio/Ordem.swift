import Foundation

// A FILA DO TREINO NO RELÓGIO (16/12/2026, pedido do Rafael)
//
// Antes o relógio só conhecia o exercício da vez: com o iPhone bloqueado, a
// tela do treino dormia, o próximo não chegava e o "Feito" ficava apagado.
// Agora o iPhone manda o treino inteiro que falta (`lista`), e o relógio
// refaz a fila em cima dele com o que foi tocado AQUI e o iPhone ainda não
// confirmou. A tela é sempre "o que o iPhone mandou + o que falta confirmar".
//
// A regra é a mesma de src/lib/ordem-do-treino.ts (plataforma-treinos): o
// escolhido primeiro, depois a sequência, e os pulados no fim. Mudou aqui,
// muda lá (o teste scripts/ordem-do-treino.test.mts confere as duas).

/// Uma série do plano: "2x10 · 7 kg", o descanso dela e a posição na lista
/// do exercício (i = -1 no exercício sem séries por linha).
struct SerieDoPlano: Equatable {
    var texto: String
    var descanso: Int
    var i: Int

    init(texto: String, descanso: Int, i: Int) {
        self.texto = texto
        self.descanso = descanso
        self.i = i
    }

    init(_ item: [String: Any]) {
        texto = (item["t"] as? String) ?? ""
        descanso = (item["d"] as? Int) ?? 0
        i = (item["i"] as? Int) ?? -1
    }

    static func ler(_ json: String?) -> [SerieDoPlano] {
        return (lerLista(json) ?? []).map { SerieDoPlano($0) }
    }
}

/// Um exercício que falta fazer (ExercicioDoRelogio em treino-ao-vivo.ts).
struct ExercicioDaFila: Equatable, Identifiable {
    var id: String
    var nome: String
    var aerobico: Bool
    var acessorio: String?
    /// "3x12 · 7 kg" quando não há texto por série.
    var texto: String?
    var plano: [SerieDoPlano]
    /// A série da vez no plano.
    var pos: Int
    var descanso: Int
    /// O aluno deixou para depois.
    var depois: Bool
    /// O lugar na sequência, sem contar o escolhido.
    var ordem: Int

    /// Quantos "Feito" o exercício pede (sem plano, um).
    var series: Int { return max(plano.count, 1) }

    /// nil = o site não mandou a lista (versão antiga).
    static func ler(_ json: String?) -> [ExercicioDaFila]? {
        guard let itens = lerLista(json) else { return nil }
        var fila: [ExercicioDaFila] = []
        for (n, d) in itens.enumerated() {
            guard let id = d["id"] as? String, !id.isEmpty else { continue }
            let plano = (d["p"] as? [[String: Any]]) ?? []
            fila.append(ExercicioDaFila(
                id: id,
                nome: (d["n"] as? String) ?? "",
                aerobico: (d["a"] as? Bool) ?? false,
                acessorio: d["ac"] as? String,
                texto: d["t"] as? String,
                plano: plano.map { SerieDoPlano($0) },
                pos: (d["pos"] as? Int) ?? 0,
                descanso: (d["d"] as? Int) ?? 0,
                depois: (d["dep"] as? Bool) ?? false,
                ordem: (d["o"] as? Int) ?? n
            ))
        }
        return fila
    }
}

/// O que foi tocado no relógio e o iPhone ainda não confirmou.
struct AcaoDoRelogio: Codable, Equatable {
    var id: String
    /// "serieFeita", "esteiraFeita", "pular" ou "escolher".
    var acao: String
    var sessaoId: String
    var exercicioId: String
    /// A posição da série no exercício e o descanso dela.
    var i: Int
    var descanso: Int
    var quando: Date
}

struct FilaDoTreino {
    private(set) var itens: [ExercicioDaFila]
    private(set) var foco: String?
    private(set) var feitos: Int

    init(lista: [ExercicioDaFila], feitos: Int) {
        self.itens = lista
        self.feitos = feitos
        self.foco = nil
        // O primeiro fora do lugar dele é o que o aluno escolheu.
        if let primeiro = lista.first, lista.contains(where: { $0.ordem < primeiro.ordem }) {
            self.foco = primeiro.id
        }
    }

    /// Na ordem em que será feito: o primeiro é o da vez.
    var emOrdem: [ExercicioDaFila] {
        let seguidos = itens.sorted { $0.ordem < $1.ordem }
        guard let escolhido = seguidos.first(where: { $0.id == foco }) else { return seguidos }
        return [escolhido] + seguidos.filter { $0.id != escolhido.id }
    }

    mutating func aplicar(_ a: AcaoDoRelogio) {
        guard let n = itens.firstIndex(where: { $0.id == a.exercicioId }) else { return }
        switch a.acao {
        case "serieFeita":
            itens[n].pos += 1
            if itens[n].pos >= itens[n].series { terminar(n) }
        case "esteiraFeita":
            terminar(n)
        case "pular":
            let ultimo = itens.map { $0.ordem }.max() ?? 0
            itens[n].ordem = ultimo + 1
            itens[n].depois = true
            foco = nil
        case "escolher":
            foco = a.exercicioId
        default:
            break
        }
    }

    private mutating func terminar(_ n: Int) {
        if foco == itens[n].id { foco = nil }
        itens.remove(at: n)
        feitos += 1
    }
}

private func lerLista(_ json: String?) -> [[String: Any]]? {
    guard let json, let dados = json.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: dados)) as? [[String: Any]]
}
