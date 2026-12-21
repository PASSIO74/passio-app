import AuthenticationServices
import SafariServices
import UIKit
import WebKit

/// PASSIO en plein écran. Les écrans viennent du site ; ce fichier porte ce que
/// le site ne peut pas faire seul sur iPhone : connexion Google, caméra et micro,
/// enregistrement de fichiers, liens externes, écran hors connexion.
final class EcranPassio: UIViewController {
    private static let hote = "passio-app.netlify.app"
    private static let schemaRetour = "fr.passio.app"

    private var web: WKWebView!
    private let horsLigne = UIStackView()
    private var connexion: ASWebAuthenticationSession?
    private var connexionApple = false
    private var fichiers: [ObjectIdentifier: URL] = [:]

    private var depart: URL {
        #if DEBUG
        // Les essais ne comptent pas dans l'audience (CLAUDE.md, ?equipe=1).
        return URL(string: "https://\(Self.hote)/?equipe=1")!
        #else
        return URL(string: "https://\(Self.hote)/")!
        #endif
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Fond")

        let reglages = WKWebViewConfiguration()
        reglages.allowsInlineMediaPlayback = true
        reglages.mediaTypesRequiringUserActionForPlayback = []
        // Avec WKAppBoundDomains (Info.plist) : c'est ce qui autorise le service
        // worker, donc le mode hors ligne du site.
        reglages.limitsNavigationsToAppBoundDomains = true
        // Le site reconnaît Safari et l'application installée : ni bandeau
        // « Installer », ni redirection vers un autre navigateur.
        let version = UIDevice.current.systemVersion.split(separator: ".").prefix(2).joined(separator: ".")
        reglages.applicationNameForUserAgent = "Version/\(version) Mobile/15E148 Safari/604.1 PassioIOS/1"
        reglages.userContentController.addUserScript(WKUserScript(
            source: "Object.defineProperty(navigator,'standalone',{configurable:true,get:function(){return true}});"
                // Ce que cette version de l'application sait faire : le site n'affiche
                // « Continuer avec Apple » que s'il lit `apple` ici.
                + "window.PASSIO_IOS={apple:true};",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        reglages.userContentController.add(Relais(self), name: "passio")

        web = WKWebView(frame: .zero, configuration: reglages)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        #if DEBUG
        web.isInspectable = true
        #endif
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)

        preparerHorsLigne()
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            horsLigne.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            horsLigne.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            horsLigne.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32),
        ])
        web.load(URLRequest(url: depart))
    }

    // MARK: Hors connexion

    private func preparerHorsLigne() {
        let logo = UIImageView(image: UIImage(named: "Logo"))
        logo.contentMode = .scaleAspectFit
        let titre = UILabel()
        titre.text = "Pas de connexion"
        titre.font = .preferredFont(forTextStyle: .title2)
        titre.textColor = .black
        let texte = UILabel()
        texte.text = "Vérifie ton réseau, puis réessaie."
        texte.font = .preferredFont(forTextStyle: .body)
        texte.textColor = .darkGray
        texte.numberOfLines = 0
        texte.textAlignment = .center
        var style = UIButton.Configuration.filled()
        style.title = "Réessayer"
        style.baseBackgroundColor = UIColor(red: 109 / 255, green: 40 / 255, blue: 217 / 255, alpha: 1)
        style.buttonSize = .large
        let bouton = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in self?.reessayer() })
        horsLigne.axis = .vertical
        horsLigne.alignment = .center
        horsLigne.spacing = 16
        [logo, titre, texte, bouton].forEach(horsLigne.addArrangedSubview)
        horsLigne.isHidden = true
        horsLigne.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(horsLigne)
    }

    private func reessayer() {
        horsLigne.isHidden = true
        web.isHidden = false
        web.load(URLRequest(url: web.url ?? depart))
    }

    // MARK: Connexion Google

    /// Google refuse sa connexion dans une vue web intégrée. On la mène dans la
    /// fenêtre sécurisée d'Apple, puis on rend le résultat au site, qui le lit
    /// comme au retour d'un navigateur.
    private func estConnexionExterne(_ url: URL) -> Bool {
        url.scheme == "https" && url.host?.hasSuffix(".supabase.co") == true && url.path == "/auth/v1/authorize"
    }

    private func connecter(_ url: URL) {
        guard connexion == nil, var adresse = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        var champs = (adresse.queryItems ?? []).filter { $0.name != "redirect_to" }
        champs.append(URLQueryItem(name: "redirect_to", value: "\(Self.schemaRetour)://connexion"))
        adresse.queryItems = champs
        guard let cible = adresse.url else { return }

        let session = ASWebAuthenticationSession(url: cible, callbackURLScheme: Self.schemaRetour) { [weak self] retour, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.connexion = nil
                guard let retour, retour.host == "connexion" else { return }
                self.rendreAuSite(retour)
            }
        }
        session.presentationContextProvider = self
        connexion = session
        if !session.start() { connexion = nil }
    }

    private func rendreAuSite(_ retour: URL) {
        let parties = URLComponents(url: retour, resolvingAgainstBaseURL: false)
        var suite = "/"
        if let question = parties?.percentEncodedQuery { suite += "?" + question }
        if let fragment = parties?.percentEncodedFragment { suite += "#" + fragment }
        web.callAsyncJavaScript("history.replaceState(null, '', suite); location.reload();",
                                arguments: ["suite": suite], in: nil, in: .page)
    }

    // MARK: Connexion Apple

    /// « Se connecter avec Apple », exigé par l'App Store dès qu'une autre connexion
    /// tierce (Google) est proposée. Le site fournit l'empreinte d'un nombre à usage
    /// unique ; Apple la scelle dans le jeton, et le site présente le nombre lui-même
    /// à Supabase (`signInWithIdToken`) : un jeton intercepté ne se rejoue pas.
    /// Le jeton ne quitte l'application que vers la page qui l'a demandé.
    fileprivate func recevoir(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == Self.hote,
              let corps = message.body as? [String: Any], corps["action"] as? String == "apple",
              let empreinte = corps["nonce"] as? String, empreinte.count == 64, !connexionApple else { return }
        connexionApple = true
        let demande = ASAuthorizationAppleIDProvider().createRequest()
        demande.requestedScopes = [.fullName, .email]
        demande.nonce = empreinte
        let controleur = ASAuthorizationController(authorizationRequests: [demande])
        controleur.delegate = self
        controleur.presentationContextProvider = self
        controleur.performRequests()
    }

    private func repondreApple(_ detail: [String: Any]) {
        connexionApple = false
        web.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('passio-apple', { detail: detail }));",
                                arguments: ["detail": detail], in: nil, in: .page)
    }

    // MARK: Liens

    private func ouvrirDehors(_ url: URL) {
        if url.scheme == "http" || url.scheme == "https" {
            let safari = SFSafariViewController(url: url)
            present(safari, animated: true)
        } else if ["mailto", "tel", "sms", "facetime", "maps", "whatsapp"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
        }
    }

    private func estPassio(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == Self.hote && !url.path.hasPrefix("/pilotage")
    }
}

// MARK: - Navigation

extension EcranPassio: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        // Les cadres intérieurs (contrôle anti-robot) et target=_blank se jugent ailleurs.
        guard let cadre = action.targetFrame, cadre.isMainFrame else { return decisionHandler(.allow) }
        if estConnexionExterne(url) {
            decisionHandler(.cancel)
            connecter(url)
        } else if estPassio(url) {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            ouvrirDehors(url)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor reponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(reponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let erreur = error as NSError
        // Navigation annulée par nous, ou devenue un téléchargement : pas une panne.
        guard erreur.domain == NSURLErrorDomain, erreur.code != NSURLErrorCancelled else { return }
        web.isHidden = true
        horsLigne.isHidden = false
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Geste de démonstration (outils/captures-store.sh) : un écran à ouvrir avant la capture.
        if let geste = ProcessInfo.processInfo.environment["PASSIO_GESTE"], !geste.isEmpty {
            DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
                webView.evaluateJavaScript(geste) { _, _ in print("GESTE_PASSIO fait") }
            }
        }
        // Constat lu par outils/essai-simulateur.sh.
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) {
            let constat = """
            var r = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
            return JSON.stringify({ hote: location.hostname, titre: document.title,
              standalone: navigator.standalone === true, serviceWorker: !!(r && r.active),
              ecran: !!document.querySelector('#screen-feed.active'),
              cartes: document.querySelectorAll('#feedList > *').length,
              bandeauInstaller: !!document.getElementById('installerBandeau') });
            """
            webView.callAsyncJavaScript(constat, arguments: [:], in: nil, in: .page) { resultat in
                print("CONSTAT_PASSIO \(resultat)")
            }
        }
    }
    #endif
}

// MARK: - Fenêtres, caméra et micro

extension EcranPassio: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if estConnexionExterne(url) {
            connecter(url)
        } else if estPassio(url) {
            webView.load(action.request)
        } else if url.scheme == "blob" || url.scheme == "data" {
            webView.startDownload(using: action.request) { $0.delegate = self }
        } else {
            ouvrirDehors(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        // iOS a déjà posé sa propre question : on ne la pose pas deux fois au site.
        decisionHandler(origin.host == Self.hote && frame.isMainFrame ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        demander(message, annuler: false) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        demander(message, annuler: true, reponse: completionHandler)
    }

    private func demander(_ message: String, annuler: Bool, reponse: @escaping (Bool) -> Void) {
        guard presentedViewController == nil else { return reponse(false) }
        let boite = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        if annuler { boite.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in reponse(false) }) }
        boite.addAction(UIAlertAction(title: "OK", style: .default) { _ in reponse(true) })
        present(boite, animated: true)
    }
}

// MARK: - Fichiers enregistrés

extension EcranPassio: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dossier = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
            let fichier = dossier.appendingPathComponent((suggestedFilename as NSString).lastPathComponent)
            fichiers[ObjectIdentifier(download)] = fichier
            completionHandler(fichier)
        } catch {
            completionHandler(nil)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let fichier = fichiers.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let feuille = UIActivityViewController(activityItems: [fichier], applicationActivities: nil)
        feuille.popoverPresentationController?.sourceView = view
        present(feuille, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        fichiers.removeValue(forKey: ObjectIdentifier(download))
    }
}

extension EcranPassio: ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        view.window ?? ASPresentationAnchor()
    }
}

// MARK: - Connexion Apple

extension EcranPassio: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        view.window ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController,
                                 didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let identite = authorization.credential as? ASAuthorizationAppleIDCredential,
              let donnees = identite.identityToken, let jeton = String(data: donnees, encoding: .utf8) else {
            repondreApple(["erreur": "jeton"])
            return
        }
        // Apple ne donne le nom qu'à la toute première connexion : on le transmet tel quel.
        var detail: [String: Any] = ["jeton": jeton]
        if let prenom = identite.fullName?.givenName { detail["prenom"] = prenom }
        if let nom = identite.fullName?.familyName { detail["nom"] = nom }
        repondreApple(detail)
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let annule = (error as? ASAuthorizationError)?.code == .canceled
        repondreApple(["erreur": annule ? "annule" : "echec"])
    }
}

/// Le contrôleur de contenu retient fortement son destinataire : ce relais évite le cycle.
private final class Relais: NSObject, WKScriptMessageHandler {
    private weak var ecran: EcranPassio?
    init(_ ecran: EcranPassio) { self.ecran = ecran }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        ecran?.recevoir(message)
    }
}
