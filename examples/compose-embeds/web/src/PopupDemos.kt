import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider

@Composable
fun PopupOffsetDemo() {
    var isPopupOpen by remember { mutableStateOf(false) }

    Box(Modifier.padding(24.dp)) {
        Button(onClick = { isPopupOpen = !isPopupOpen }) {
            Text("Toggle popup")
        }

        if (isPopupOpen) {
            Popup(
                alignment = Alignment.TopStart,
                offset = IntOffset(30, 70),
                onDismissRequest = { isPopupOpen = false }
            ) {
                Box(
                    Modifier
                        .background(Color.LightGray, RoundedCornerShape(4.dp))
                        .padding(12.dp)
                ) {
                    Text("Popup content on top of UI")
                }
            }
        }
    }
}

@Composable
fun PopupAnchorDemo() {
    var isPopupOpen by remember { mutableStateOf(false) }

    val belowAnchor = remember {
        object : PopupPositionProvider {
            override fun calculatePosition(
                anchorBounds: IntRect,
                windowSize: IntSize,
                layoutDirection: LayoutDirection,
                popupContentSize: IntSize
            ): IntOffset = IntOffset(
                x = anchorBounds.left - 20,
                y = anchorBounds.bottom - 20
            )
        }
    }

    Column(Modifier.padding(24.dp)) {
        Box {
            Button(onClick = { isPopupOpen = !isPopupOpen }) {
                Text("Toggle menu")
            }

            if (isPopupOpen) {
                Popup(
                    popupPositionProvider = belowAnchor,
                    onDismissRequest = { isPopupOpen = false }
                ) {
                    Box(
                        Modifier
                            .background(Color.White, RoundedCornerShape(4.dp))
                            .padding(12.dp)
                    ) {
                        Text("Anchored to the button")
                    }
                }
            }
        }
    }
}
