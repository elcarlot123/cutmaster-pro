package com.elcarlot.elcarlotcutpro

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Ink = Color(0xFF101923)
private val Panel = Color(0xFF1A2733)
private val Lime = Color(0xFFC6F36B)
private val Muted = Color(0xFF9EADB8)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { ElcarlotCutApp() }
    }
}

private enum class Screen(val title: String) {
    HOME("Ringkasan"), PROJECT("Proyek"), CUTLIST("Daftar potong"),
    OPTIMIZER("Optimasi"), MATERIALS("Material")
}

@Composable
private fun ElcarlotCutApp() {
    var screen by remember { mutableStateOf(Screen.HOME) }
    var projectName by remember { mutableStateOf("") }
    var partName by remember { mutableStateOf("") }
    var partLength by remember { mutableStateOf("600") }
    var partWidth by remember { mutableStateOf("400") }
    var quantity by remember { mutableStateOf("1") }
    var savedParts by remember { mutableIntStateOf(0) }

    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Lime, onPrimary = Ink, background = Ink, surface = Panel,
            onSurface = Color(0xFFEAF0F4), secondary = Color(0xFF70AFFF)
        )
    ) {
        Scaffold(
            containerColor = Ink,
            bottomBar = {
                NavigationBar(containerColor = Panel, contentColor = Color.White) {
                    val items = listOf(
                        Screen.HOME to Icons.Default.Dashboard,
                        Screen.PROJECT to Icons.Default.Folder,
                        Screen.CUTLIST to Icons.Default.ViewList,
                        Screen.OPTIMIZER to Icons.Default.AutoAwesome,
                        Screen.MATERIALS to Icons.Default.Warehouse
                    )
                    items.forEach { (item, icon) ->
                        NavigationBarItem(
                            selected = screen == item,
                            onClick = { screen = item },
                            icon = { Icon(icon, contentDescription = item.title) },
                            label = { Text(item.title, fontSize = 10.sp) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Lime, selectedTextColor = Lime,
                                indicatorColor = Color(0xFF34432B),
                                unselectedIconColor = Muted, unselectedTextColor = Muted
                            )
                        )
                    }
                }
            }
        ) { padding ->
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 18.dp),
                contentPadding = PaddingValues(top = 22.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                item {
                    Column {
                        Text("ELCARLOTCUT", color = Lime, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                        Text("elcarlotcut optimizer", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        Text("Furniture cutting workspace · Offline", color = Muted, fontSize = 12.sp)
                    }
                }
                when (screen) {
                    Screen.HOME -> {
                        item { SectionTitle("Ringkasan workshop", "Rencanakan pemotongan sheet dengan presisi.") }
                        item { MetricCard("Daftar potong aktif", "$savedParts item", "Data sesi ini") }
                        item { MetricCard("Status aplikasi", "OFFLINE READY", "Tidak meminta izin internet") }
                        item { ActionCard("Mulai proyek", "Masukkan ukuran komponen dan jumlahnya.") { screen = Screen.PROJECT } }
                    }
                    Screen.PROJECT -> {
                        item { SectionTitle("Proyek baru", "Buat identitas pekerjaan pemotongan.") }
                        item {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                OutlinedTextField(projectName, { projectName = it }, label = { Text("Nama proyek") }, modifier = Modifier.fillMaxWidth())
                                Button(onClick = { screen = Screen.CUTLIST }, enabled = projectName.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                                    Text("Lanjut ke daftar potong")
                                }
                            }
                        }
                    }
                    Screen.CUTLIST -> {
                        item { SectionTitle("Daftar potong", "Ukuran dalam milimeter.") }
                        item {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                OutlinedTextField(partName, { partName = it }, label = { Text("Nama komponen") }, modifier = Modifier.fillMaxWidth())
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(partLength, { partLength = it }, label = { Text("Panjang (mm)") }, modifier = Modifier.weight(1f))
                                    OutlinedTextField(partWidth, { partWidth = it }, label = { Text("Lebar (mm)") }, modifier = Modifier.weight(1f))
                                }
                                OutlinedTextField(quantity, { quantity = it }, label = { Text("Jumlah") }, modifier = Modifier.fillMaxWidth())
                                Button(onClick = { savedParts += (quantity.toIntOrNull() ?: 1).coerceAtLeast(1); partName = "" }, enabled = partName.isNotBlank() && partLength.toIntOrNull() != null && partWidth.toIntOrNull() != null, modifier = Modifier.fillMaxWidth()) {
                                    Text("Tambah komponen")
                                }
                            }
                        }
                        item { MetricCard("Jumlah komponen tercatat", "$savedParts pcs", "Penghitung sementara sesi ini") }
                    }
                    Screen.OPTIMIZER -> {
                        item { SectionTitle("Sheet optimizer", "Mesin optimasi native akan ditempatkan di modul ini.") }
                        item { MetricCard("Ukuran sheet standar", "1220 × 2440 mm", "Dapat dikonfigurasi per material") }
                        item { MetricCard("Algoritma target", "MaxRects + Guillotine", "Porting dan validasi hasil merupakan tahap berikutnya") }
                    }
                    Screen.MATERIALS -> {
                        item { SectionTitle("Inventaris material", "Material awal mengikuti data proyek web.") }
                        item { MetricCard("Plywood", "1220 × 2440 mm", "Tebal dan stok dapat dikembangkan") }
                        item { MetricCard("MDF", "1220 × 2440 mm", "Tebal dan stok dapat dikembangkan") }
                    }
                }
                item {
                    Text("Semua proses dirancang berjalan di perangkat. Belum ada sinkronisasi cloud.", color = Muted, fontSize = 11.sp)
                }
            }
        }
    }
}

@Composable
private fun SectionTitle(title: String, subtitle: String) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Text(subtitle, color = Muted, fontSize = 13.sp)
    }
}

@Composable
private fun MetricCard(label: String, value: String, detail: String) {
    Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(label.uppercase(), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            Text(value, color = Lime, fontSize = 21.sp, fontWeight = FontWeight.Bold)
            Text(detail, color = Muted, fontSize = 12.sp)
        }
    }
}

@Composable
private fun ActionCard(title: String, detail: String, onClick: () -> Unit) {
    Card(onClick = onClick, colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(title, color = Color.White, fontWeight = FontWeight.Bold)
                Text(detail, color = Muted, fontSize = 12.sp)
            }
            Icon(Icons.Default.ArrowForward, contentDescription = null, tint = Lime)
        }
    }
}
