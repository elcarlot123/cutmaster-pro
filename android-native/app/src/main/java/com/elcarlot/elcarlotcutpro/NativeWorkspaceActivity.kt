package com.elcarlot.elcarlotcutpro

import android.os.Bundle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

class NativeWorkspaceActivity : ComponentActivity() {
    private fun load(): List<CutPart> = runCatching {
        val a=JSONArray(getSharedPreferences("cut-data",MODE_PRIVATE).getString("parts","[]"))
        (0 until a.length()).map { i -> a.getJSONObject(i).let { CutPart(it.getString("id"),it.getString("name"),it.getDouble("w"),it.getDouble("h"),it.optInt("q",1),it.optBoolean("rotate",true)) } }
    }.getOrDefault(emptyList())
    private fun save(parts: List<CutPart>) {
        val a=JSONArray()
        parts.forEach { a.put(JSONObject().put("id",it.id).put("name",it.name).put("w",it.width).put("h",it.length).put("q",it.quantity).put("rotate",it.rotationAllowed)) }
        getSharedPreferences("cut-data",MODE_PRIVATE).edit().putString("parts",a.toString()).apply()
    }
    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); setContent { Workspace(load(),::save) } }
}

@Composable
private fun Workspace(initial: List<CutPart>, persist: (List<CutPart>)->Unit) {
    val parts= remember { mutableStateListOf<CutPart>().apply { addAll(initial) } }
    var result by remember { mutableStateOf<CutResult?>(null) }
    var message by remember { mutableStateOf("") }
    val context = LocalContext.current
    val exportLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri != null) runCatching {
            val array = JSONArray()
            parts.forEach { p -> array.put(JSONObject().put("id",p.id).put("name",p.name).put("w",p.width).put("h",p.length).put("q",p.quantity).put("rotate",p.rotationAllowed)) }
            context.contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(JSONObject().put("format","elcarlotcut-backup-v1").put("parts",array).toString(2)) }
            message = "Cadangan berhasil diekspor."
        }.onFailure { message = "Gagal ekspor: " + it.message }
    }
    val importLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) runCatching {
            val raw = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() } ?: error("File tidak dapat dibaca.")
            val root = JSONObject(raw)
            require(root.optString("format") == "elcarlotcut-backup-v1") { "Format cadangan tidak dikenali." }
            val array = root.getJSONArray("parts")
            val restored = (0 until array.length()).map { i ->
                val p = array.getJSONObject(i)
                CutPart(p.getString("id"),p.getString("name"),p.getDouble("w"),p.getDouble("h"),p.optInt("q",1),p.optBoolean("rotate",true))
            }
            parts.clear(); parts.addAll(restored); persist(parts.toList()); result = null
            message = "Cadangan berhasil dipulihkan: " + restored.size + " jenis komponen."
        }.onFailure { message = "Gagal impor: " + it.message }
    }
    var name by remember { mutableStateOf("") }; var w by remember { mutableStateOf("400") }
    var h by remember { mutableStateOf("600") }; var q by remember { mutableStateOf("1") }
    var sw by remember { mutableStateOf("1220") }; var sh by remember { mutableStateOf("2440") }
    var kerf by remember { mutableStateOf("2") }; var mode by remember { mutableStateOf("balanced") }
    MaterialTheme(colorScheme=darkColorScheme(primary=Color(0xFFC6F36B),background=Color(0xFF101923),surface=Color(0xFF1A2733))) {
        Scaffold(containerColor=Color(0xFF101923)) { pad ->
            LazyColumn(Modifier.fillMaxSize().padding(pad).padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp),contentPadding=PaddingValues(bottom=24.dp)) {
                item { Text("ELCARLOTCUT",color=Color(0xFFC6F36B)); Text("elcarlotcut optimizer",style=MaterialTheme.typography.headlineMedium,color=Color.White); Text("Native Android · Offline",color=Color.LightGray) }
                item { Text("DAFTAR POTONG",color=Color(0xFFC6F36B)); OutlinedTextField(name,{name=it},label={Text("Nama komponen")},modifier=Modifier.fillMaxWidth()) }
                item { Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick={exportLauncher.launch("elcarlotcut-backup.json")},modifier=Modifier.weight(1f)) { Text("Ekspor backup") }
                    OutlinedButton(onClick={importLauncher.launch(arrayOf("application/json"))},modifier=Modifier.weight(1f)) { Text("Pulihkan backup") }
                } }
                item { Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) { OutlinedTextField(w,{w=it},label={Text("Lebar mm")},modifier=Modifier.weight(1f)); OutlinedTextField(h,{h=it},label={Text("Panjang mm")},modifier=Modifier.weight(1f)) } }
                item { OutlinedTextField(q,{q=it},label={Text("Jumlah")},modifier=Modifier.fillMaxWidth()) }
                item { Button(onClick={
                    val ww=w.toDoubleOrNull(); val hh=h.toDoubleOrNull(); val qq=q.toIntOrNull()
                    if(name.isBlank()||ww==null||hh==null||qq==null||ww<=0||hh<=0||qq<=0) message="Periksa nama, ukuran, dan jumlah."
                    else { parts.add(CutPart("p-${System.currentTimeMillis()}",name.trim(),ww,hh,qq)); persist(parts.toList()); name=""; message="Komponen disimpan."; result=null }
                },modifier=Modifier.fillMaxWidth()) { Text("Tambah ke daftar") } }
                items(parts) { p ->
                    Card(Modifier.fillMaxWidth()) { Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) { Text(p.name); Text("${p.width} × ${p.length} mm · ${p.quantity} pcs",color=Color.Gray) }
                        TextButton(onClick={parts.remove(p);persist(parts.toList());result=null}) { Text("Hapus") }
                    } }
                }
                item { Text("PENGATURAN SHEET",color=Color(0xFFC6F36B)); Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(sw,{sw=it},label={Text("Lebar sheet")},modifier=Modifier.weight(1f))
                    OutlinedTextField(sh,{sh=it},label={Text("Panjang sheet")},modifier=Modifier.weight(1f))
                } }
                item { OutlinedTextField(kerf,{kerf=it},label={Text("Kerf (mm)")},modifier=Modifier.fillMaxWidth()) }
                item { Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    FilterChip(mode=="balanced",{mode="balanced"},label={Text("MaxRects")})
                    FilterChip(mode=="guillotine",{mode="guillotine"},label={Text("Guillotine")})
                    FilterChip(mode=="waste",{mode="waste"},label={Text("Min waste")})
                } }
                item { Button(enabled=parts.isNotEmpty(),onClick={
                    try { result=CutOptimizer.optimize(parts.toList(),SheetOptions(sheetWidth=sw.toDouble(),sheetLength=sh.toDouble(),kerf=kerf.toDouble(),mode=mode)); message="" }
                    catch(e:Exception) { result=null; message=e.message ?: "Optimasi gagal" }
                },modifier=Modifier.fillMaxWidth()) { Text("HITUNG OPTIMASI") } }
                if(message.isNotBlank()) item { Text(message,color=Color(0xFFFF8888)) }
                result?.let { r ->
                    item { Text("HASIL OPTIMASI",color=Color(0xFFC6F36B)); Text("${r.totals.totalSheets} sheet · ${r.algorithm} · utilisasi ${"%.1f".format(r.totals.utilization)}%",color=Color.White) }
                    items(r.sheets) { s ->
                        CutDiagram(s)
                        Card(Modifier.fillMaxWidth()) { Column(Modifier.padding(12.dp)) {
                            Text("Sheet ${s.number} · ${s.placements.size} komponen")
                            s.placements.forEach { p -> Text("${p.name} ${p.width.toInt()}×${p.length.toInt()} @ ${p.x.toInt()},${p.y.toInt()}${if(p.rotated)" (rotasi)" else ""}",style=MaterialTheme.typography.bodySmall) }
                        } }
                    }
                }
                item { Text("Tersimpan lokal pada perangkat. Tidak memerlukan internet.",color=Color.Gray,style=MaterialTheme.typography.bodySmall) }
            }
        }
    }
}
