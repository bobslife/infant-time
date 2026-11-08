import Capacitor
import UIKit

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(WidgetBridgePlugin())
        bridge?.registerPluginInstance(CsvSharePlugin())
    }
}

@objc(CsvSharePlugin)
public final class CsvSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CsvSharePlugin"
    public let jsName = "CsvShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    @objc func share(_ call: CAPPluginCall) {
        guard let fileName = call.getString("fileName"),
              fileName.range(of: #"^infant-time-records-[0-9]{4}-[0-9]{2}-[0-9]{2}\.csv$"#, options: .regularExpression) != nil,
              let content = call.getString("content"), !content.isEmpty else {
            call.reject("CSV 파일 정보가 올바르지 않아요.")
            return
        }

        let files = FileManager.default
        let directory = files.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = directory.appendingPathComponent(fileName)
        do {
            try files.createDirectory(at: directory, withIntermediateDirectories: true)
            try content.write(to: file, atomically: true, encoding: .utf8)
        } catch {
            try? files.removeItem(at: directory)
            call.reject("CSV 파일을 만들지 못했어요.", nil, error)
            return
        }

        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController, controller.presentedViewController == nil else {
                try? files.removeItem(at: directory)
                call.reject("공유 화면을 열지 못했어요.")
                return
            }

            let activity = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            if let popover = activity.popoverPresentationController {
                popover.sourceView = controller.view
                popover.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
            }
            activity.completionWithItemsHandler = { _, _, _, error in
                try? files.removeItem(at: directory)
                if let error {
                    call.reject("CSV 파일을 공유하지 못했어요.", nil, error)
                } else {
                    call.resolve()
                }
            }
            controller.present(activity, animated: true)
        }
    }
}
