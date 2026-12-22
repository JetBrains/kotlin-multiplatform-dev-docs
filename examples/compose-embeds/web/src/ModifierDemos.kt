import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.paddingFromBaseline
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.ColorPainter
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp

private val commonModifier = Modifier
    .padding(16.dp)
    .background(Color.LightGray)

@Composable
fun ModifierChainDemo() {
    Box(
        modifier = Modifier.drawBehind {
            drawRect(
                color = Color.Blue,
                style = Stroke(width = 2.dp.toPx())
            )
        }
    ) {
        ChainedGreeting("Kotlin")
    }
}

@Composable
private fun ChainedGreeting(name: String) {
    Column(
        modifier = Modifier
            .padding(24.dp)
            .fillMaxWidth()
    ) {
        Text(text = "Hello,")
        Text(text = name)
    }
}

@Composable
fun ModifierSizeDemo() {
    Row(
        modifier = Modifier
            .size(width = 400.dp, height = 100.dp)
            .drawBehind {
                drawRect(
                    color = Color.Blue,
                    style = Stroke(width = 2.dp.toPx())
                )
            }
    ) {
        Image(
            painter = ColorPainter(Color.Cyan),
            contentDescription = "Solid image placeholder",
            modifier = Modifier.requiredSize(150.dp)
        )
        Column {
            Text("Remaining row content")
        }
    }
}

@Composable
fun ModifierBaselineDemo() {
    Box(
        modifier = Modifier.drawBehind {
            val y = 50.dp.toPx()
            drawLine(
                color = Color.Blue,
                start = Offset(0f, y),
                end = Offset(size.width, y),
                strokeWidth = 1.dp.toPx()
            )
        }
    ) {
        Column {
            Text(
                text = "Title",
                modifier = Modifier.paddingFromBaseline(top = 50.dp)
            )
            Text(text = "Subtitle")
        }
    }
}

@Composable
fun ModifierOffsetDemo() {
    Row {
        Box(
            modifier = Modifier
                .width(12.dp)
                .fillMaxHeight()
                .drawBehind {
                    drawLine(
                        color = Color.Blue,
                        start = Offset(6.dp.toPx(), 0f),
                        end = Offset(6.dp.toPx(), size.height),
                        strokeWidth = 1.dp.toPx()
                    )
                }
        )
        Column {
            Text(text = "Title")
            Text(
                text = "Subtitle",
                modifier = Modifier.offset(x = 4.dp)
            )
        }
    }
}

@Composable
fun ModifierMatchDemo() {
    var longText by remember { mutableStateOf(false) }

    Column {
        Box {
            Spacer(
                modifier = Modifier
                    .matchParentSize()
                    .background(Color.LightGray)
            )
            Card(
                modifier = Modifier.padding(8.dp),
                colors = CardDefaults.cardColors(containerColor = Color.Transparent)
            ) {
                Text(
                    if (longText) {
                        "This longer label changes the card and gray spacer size"
                    } else {
                        "Short label"
                    },
                    modifier = Modifier.padding(12.dp)
                )
            }
        }
        Button(onClick = { longText = !longText }) {
            Text(if (longText) "Show short text" else "Show long text")
        }
    }
}

@Composable
fun ModifierWeightDemo() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
    ) {
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight()
                .background(Color.Cyan)
        )
        Column(
            modifier = Modifier
                .weight(2f)
                .fillMaxHeight()
                .background(Color.Magenta)
        ) {
            Text("Weight 2")
        }
    }
}

@Composable
fun ModifierReuseDemo() {
    var clicks by remember { mutableStateOf(0) }

    Column {
        Text("Reusable modifier", modifier = commonModifier)
        Button(
            onClick = { clicks++ },
            modifier = commonModifier,
            colors = ButtonDefaults.buttonColors(containerColor = Color.Transparent)
        ) {
            Text("Clicked $clicks times")
        }
    }
}
