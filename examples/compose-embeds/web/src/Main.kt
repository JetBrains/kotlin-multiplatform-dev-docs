import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.window.ComposeViewport
import kotlin.js.ExperimentalWasmJsInterop

@OptIn(ExperimentalWasmJsInterop::class)
@JsFun("(name) => new URLSearchParams(window.location.search).get(name)")
private external fun queryParameter(name: String): String?

fun main() {
    val demo = queryParameter("demo")
    ComposeViewport("compose-demo") {
        MaterialTheme {
            when (demo) {
                null, "greeting" -> Greeting("Kotlin")
                "layout-flow" -> LayoutFlowDemo()
                "greeting-modifier" -> ModifierExample()
                "modifier-chain" -> ModifierChainDemo()
                "modifier-size" -> ModifierSizeDemo()
                "modifier-baseline" -> ModifierBaselineDemo()
                "modifier-offset" -> ModifierOffsetDemo()
                "modifier-match" -> ModifierMatchDemo()
                "modifier-weight" -> ModifierWeightDemo()
                "modifier-reuse" -> ModifierReuseDemo()
                "popup-offset" -> PopupOffsetDemo()
                "popup-anchor" -> PopupAnchorDemo()
                "test-click" -> TestClickDemo()
                "time-state" -> TimeStateDemo()
                else -> Text("Unknown demo")
            }
        }
    }
}
