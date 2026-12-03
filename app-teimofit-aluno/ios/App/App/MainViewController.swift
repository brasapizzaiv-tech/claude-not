import UIKit
import Capacitor

// Tela principal do app (a que mostra o site). Existe pra ligar o gesto do
// iPhone de deslizar da borda esquerda pra VOLTAR — o mesmo do Safari. O
// WKWebView nasce com ele desligado e o Capacitor não tem opção pra isso.
//
// E pra registrar os plugins que moram no próprio app (não vêm do npm):
// o Treino ao vivo (Live Activity + tela acesa), em TreinoAoVivoPlugin.swift,
// e o Saúde (o treino no app Saúde e os batimentos do relógio), em
// SaudePlugin.swift.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        webView?.allowsBackForwardNavigationGestures = true
        bridge?.registerPluginInstance(TreinoAoVivoPlugin())
        bridge?.registerPluginInstance(SaudePlugin())
    }
}
