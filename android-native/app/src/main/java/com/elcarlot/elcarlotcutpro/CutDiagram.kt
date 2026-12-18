package com.elcarlot.elcarlotcutpro

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.min

/** Scaled, offline cut-map preview. Coordinates are taken directly from the optimizer result in mm. */
@Composable
fun CutDiagram(sheet: CutSheet) {
    val colors = listOf(
        Color(0xFFC6F36B), Color(0xFF70AFFF), Color(0xFFFFB86B),
        Color(0xFFC49BFF), Color(0xFF65D6C4), Color(0xFFFF8FA3),
        Color(0xFFE6D36B), Color(0xFF8FC7D9)
    )
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFF1A2733))
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("PETA POTONG · SHEET ${sheet.number}", color = Color(0xFFC6F36B), fontSize = 12.sp)
            Canvas(
                modifier = Modifier.fillMaxWidth().height(250.dp)
                    .background(Color(0xFF0D151D), RoundedCornerShape(8.dp))
                    .padding(8.dp)
            ) {
                val scale = min(size.width / sheet.sheetWidth.toFloat(), size.height / sheet.sheetLength.toFloat())
                val boardW = sheet.sheetWidth.toFloat() * scale
                val boardH = sheet.sheetLength.toFloat() * scale
                val left = (size.width - boardW) / 2f
                val top = (size.height - boardH) / 2f
                drawRect(Color(0xFF667784), Offset(left, top), Size(boardW, boardH), style = Stroke(2f))
                drawRect(Color(0xFF293844), Offset(left + sheet.trimLeft.toFloat()*scale, top + sheet.trimTop.toFloat()*scale),
                    Size(sheet.usableWidth.toFloat()*scale, sheet.usableHeight.toFloat()*scale), style = Stroke(1f))
                sheet.placements.forEachIndexed { index, p ->
                    val x = left + p.x.toFloat()*scale
                    val y = top + p.y.toFloat()*scale
                    val w = p.width.toFloat()*scale
                    val h = p.length.toFloat()*scale
                    val color = colors[index % colors.size]
                    drawRect(color.copy(alpha=0.24f), Offset(x,y), Size(w,h))
                    drawRect(color, Offset(x,y), Size(w,h), style=Stroke(1.5f))
                }
            }
            Text("${sheet.placements.size} komponen · ${sheet.sheetWidth.toInt()} × ${sheet.sheetLength.toInt()} mm",
                color=Color.LightGray,fontSize=11.sp)
        }
    }
}
