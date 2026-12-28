import UIKit
import UserNotifications

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    private let ecran = EcranPassio()

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Avant la fin du lancement : sinon la notification touchée app fermée se perd.
        UNUserNotificationCenter.current().delegate = self
        let fenetre = UIWindow(frame: UIScreen.main.bounds)
        fenetre.rootViewController = ecran
        fenetre.makeKeyAndVisible()
        window = fenetre
        return true
    }

    // MARK: Liens PASSIO (site ↔ app : .well-known/apple-app-site-association)

    func application(_ application: UIApplication, continue activite: NSUserActivity,
                     restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        guard activite.activityType == NSUserActivityTypeBrowsingWeb, let url = activite.webpageURL else { return false }
        return ecran.ouvrir(url)
    }

    // MARK: Jeton de notification

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken jeton: Data) {
        ecran.recevoirJeton(jeton)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        ecran.recevoirJeton(nil)
    }
}

extension AppDelegate: UNUserNotificationCenterDelegate {
    /// App au premier plan : le site affiche déjà l'événement (cloche, messagerie).
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler finir: @escaping (UNNotificationPresentationOptions) -> Void) {
        finir([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive reponse: UNNotificationResponse,
                                withCompletionHandler finir: @escaping () -> Void) {
        if let adresse = reponse.notification.request.content.userInfo["url"] as? String,
           let url = URL(string: adresse, relativeTo: URL(string: "https://passio-app.netlify.app/"))?.absoluteURL {
            ecran.ouvrir(url)
        }
        finir()
    }
}
