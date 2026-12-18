package com.elcarlot.elcarlotcutpro

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Native Kotlin port of the repository's MaxRects / Guillotine sheet packer. All dimensions are mm. */
data class CutPart(
    val id: String, val name: String, val width: Double, val length: Double,
    val quantity: Int = 1, val rotationAllowed: Boolean = true,
    val grain: String = "any", val edgeBanding: String = "", val notes: String = ""
)
data class RemnantInput(val id: String, val width: Double, val height: Double, val projectName: String = "")
data class SheetOptions(
    val sheetWidth: Double = 1220.0, val sheetLength: Double = 2440.0,
    val kerf: Double = 2.0, val trimTop: Double = 0.0, val trimBottom: Double = 0.0,
    val trimLeft: Double = 0.0, val trimRight: Double = 0.0,
    val mode: String = "balanced", val material: String = "Plywood",
    val thickness: Int = 18, val price: Double = 0.0,
    val remnantMin: Double = 200.0, val remnants: List<RemnantInput> = emptyList()
)
data class CutPlacement(
    val id: String, val sourceId: String, val name: String, val instance: Int,
    val originalWidth: Double, val originalLength: Double,
    val width: Double, val length: Double, val rotated: Boolean,
    val x: Double, val y: Double, val allocX: Double, val allocY: Double,
    val allocWidth: Double, val allocHeight: Double, val grain: String,
    val edgeBanding: String, val notes: String
)
data class FreeRectangle(val x: Double, val y: Double, val width: Double, val height: Double)
data class CutLine(val order: Int, val axis: String, val x: Double, val y: Double, val length: Double, val retained: String, val part: String)
data class CutSheet(
    val number: Int, val source: String, val remnantId: String?, val sheetWidth: Double,
    val sheetLength: Double, val trimLeft: Double, val trimTop: Double,
    val usableWidth: Double, val usableHeight: Double, val placements: List<CutPlacement>,
    val cuts: List<CutLine>, val reusableRects: List<FreeRectangle>,
    val partArea: Double, val kerfLoss: Double, val reusableArea: Double, val unusableWaste: Double
)
data class CutTotals(
    val partArea: Double, val sheetArea: Double, val usableArea: Double, val trimLoss: Double,
    val kerfLoss: Double, val reusableRemnant: Double, val unusableWaste: Double,
    val utilization: Double, val purchasedSheets: Int, val remnantSheets: Int,
    val totalSheets: Int, val estimatedCost: Double
)
data class CutResult(val sheets: List<CutSheet>, val totals: CutTotals, val algorithm: String, val mode: String, val partsPlaced: Int)

object CutOptimizer {
    private const val E = 1e-7
    private data class Rect(val x: Double, val y: Double, val w: Double, val h: Double)
    private data class Part(val source: CutPart, val id: String, val instance: Int)
    private data class Orientation(val w: Double, val h: Double, val rotated: Boolean)
    private data class Trial(val heuristic: String, val order: String, val guillotine: Boolean)
    private data class Placed(val part: Part, val orientation: Orientation, val x: Double, val y: Double, val aw: Double, val ah: Double)
    private data class Bin(val source: String, val remnantId: String?, val sw: Double, val sh: Double,
                           val left: Double, val top: Double, val uw: Double, val uh: Double,
                           val kerf: Double, var free: MutableList<Rect>, val placed: MutableList<Placed> = mutableListOf(),
                           val cuts: MutableList<CutLine> = mutableListOf())

    fun optimize(parts: List<CutPart>, o: SheetOptions): CutResult {
        require(o.sheetWidth > 0 && o.sheetLength > 0 && o.kerf >= 0) { "Ukuran sheet atau kerf tidak valid." }
        require(listOf(o.trimTop,o.trimBottom,o.trimLeft,o.trimRight).all { it >= 0 } &&
            o.trimLeft + o.trimRight < o.sheetWidth && o.trimTop + o.trimBottom < o.sheetLength) { "Trim tidak valid." }
        val expanded = parts.flatMap { p ->
            require(p.width > 0 && p.length > 0 && p.quantity > 0) { "Ukuran atau jumlah potongan ${p.name} tidak valid." }
            (1..p.quantity).map { Part(p, "${p.id}:$it", it) }
        }
        require(expanded.isNotEmpty()) { "Tambahkan setidaknya satu potongan sebelum optimasi." }
        expanded.forEach { p ->
            require(orientations(p).any { it.w + o.kerf <= o.sheetWidth-o.trimLeft-o.trimRight+o.kerf+E &&
                it.h + o.kerf <= o.sheetLength-o.trimTop-o.trimBottom+o.kerf+E }) {
                "Potongan ${p.source.name} (${p.source.width} × ${p.source.length} mm) tidak muat pada sheet."
            }
        }
        val trials = if (o.mode == "guillotine") listOf(
            Trial("short-side","area",true), Trial("area","long-side",true),
            Trial("bottom-left","short-side",true), Trial("long-side","area",true)
        ) else listOf(
            Trial("short-side","area",false), Trial("area","long-side",false),
            Trial("bottom-left","short-side",false), Trial("long-side","area",false),
            Trial("short-side","long-side",false)
        )
        var best: CutResult? = null
        trials.forEach { t ->
            val candidate = pack(expanded,o,t)
            if (best == null || compareObjective(candidate,best!!,o.mode) < 0) best = candidate
        }
        return best!!
    }

    private fun orientations(p: Part): List<Orientation> {
        val s=p.source
        val normal=Orientation(s.width,s.length,false)
        return if (!s.rotationAllowed || s.grain=="fixed" || abs(s.width-s.length)<E) listOf(normal)
        else listOf(normal,Orientation(s.length,s.width,true))
    }
    private fun overlap(a:Rect,b:Rect)=a.x < b.x+b.w-E && a.x+a.w>b.x+E && a.y<b.y+b.h-E && a.y+a.h>b.y+E
    private fun contains(a:Rect,b:Rect)=b.x>=a.x-E && b.y>=a.y-E && b.x+b.w<=a.x+a.w+E && b.y+b.h<=a.y+a.h+E
    private fun score(r:Rect,w:Double,h:Double,heuristic:String):List<Double>? {
        val dx=r.w-w; val dy=r.h-h
        if(dx < -E || dy < -E) return null
        return when(heuristic) {
            "area" -> listOf(r.w*r.h-w*h,min(dx,dy),max(dx,dy))
            "bottom-left" -> listOf(r.y+h,r.x,min(dx,dy))
            "long-side" -> listOf(max(dx,dy),min(dx,dy),r.y)
            else -> listOf(min(dx,dy),max(dx,dy),r.y)
        }
    }
    private fun compare(a:List<Double>,b:List<Double>):Int {
        for(i in a.indices) if(abs(a[i]-b[i])>E) return a[i].compareTo(b[i])
        return 0
    }
    private fun order(a:Part,b:Part,key:String):Int {
        val x=a.source; val y=b.source
        val primary=when(key) {
            "long-side" -> max(y.width,y.length).compareTo(max(x.width,x.length))
            "short-side" -> min(y.width,y.length).compareTo(min(x.width,x.length))
            "width" -> y.width.compareTo(x.width)
            else -> (y.width*y.length).compareTo(x.width*x.length)
        }
        return if(primary!=0) primary else (y.width*y.length).compareTo(x.width*x.length)
    }
    private fun makeBin(o:SheetOptions, rem:RemnantInput?=null):Bin {
        val sw=rem?.width ?: o.sheetWidth; val sh=rem?.height ?: o.sheetLength
        val l=if(rem==null)o.trimLeft else 0.0; val t=if(rem==null)o.trimTop else 0.0
        val r=if(rem==null)o.trimRight else 0.0; val b=if(rem==null)o.trimBottom else 0.0
        val uw=sw-l-r; val uh=sh-t-b
        return Bin(if(rem==null)"stock" else "remnant",rem?.id,sw,sh,l,t,uw,uh,o.kerf,
            mutableListOf(Rect(0.0,0.0,uw+o.kerf,uh+o.kerf)))
    }
    private fun bestFit(bin:Bin,p:Part,o:SheetOptions,h:String):Pair<Rect,Orientation>? {
        var chosen:Pair<Rect,Orientation>?=null; var best:List<Double>?=null
        bin.free.forEach { r -> orientations(p).forEach { v ->
            val s=score(r,v.w+o.kerf,v.h+o.kerf,h) ?: return@forEach
            val adjusted=s.toMutableList()
            if(v.rotated && p.source.grain!="any" && p.source.grain!="fixed") adjusted[0]+=0.001
            if(best==null || compare(adjusted,best!!)<0) { best=adjusted; chosen=r to v }
        } }
        return chosen
    }
    private fun prune(input:List<Rect>):MutableList<Rect> {
        val out=mutableListOf<Rect>()
        input.forEachIndexed { i,r ->
            if(r.w<=E || r.h<=E) return@forEachIndexed
            val contained=input.indices.any { j -> i!=j && contains(input[j],r) &&
                (input[j].w>r.w+E || input[j].h>r.h+E || (j<i && input[j]==r)) }
            if(!contained) out.add(r)
        }
        return out
    }
    private fun commit(bin:Bin,p:Part,fit:Pair<Rect,Orientation>,o:SheetOptions,t:Trial) {
        val (r,v)=fit; val aw=v.w+o.kerf; val ah=v.h+o.kerf
        bin.placed.add(Placed(p,v,r.x,r.y,aw,ah))
        if(t.guillotine) {
            if(aw<r.w-E) bin.cuts.add(CutLine(bin.cuts.size+1,"vertical",r.x+v.w+o.kerf/2,r.y,
                min(r.h-(if(r.y+r.h>=bin.uh+o.kerf-E)o.kerf else 0.0),bin.sh-bin.top-r.y),"kanan",p.source.name))
            if(ah<r.h-E) bin.cuts.add(CutLine(bin.cuts.size+1,"horizontal",r.x,r.y+v.h+o.kerf/2,v.w+o.kerf/2,"atas",p.source.name))
            val rest=bin.free.filterIndexed { i,_ -> i!=bin.free.indexOf(r) }.toMutableList()
            if(r.w-aw>E) rest.add(Rect(r.x+aw,r.y,r.w-aw,r.h))
            if(r.h-ah>E) rest.add(Rect(r.x,r.y+ah,aw,r.h-ah))
            bin.free=rest
        } else {
            val next=mutableListOf<Rect>()
            bin.free.forEach { f ->
                if(!overlap(f,Rect(r.x,r.y,aw,ah))) next.add(f)
                else {
                    if(r.x>f.x+E && r.x<f.x+f.w-E) next.add(Rect(f.x,f.y,r.x-f.x,f.h))
                    if(r.x+aw<f.x+f.w-E) next.add(Rect(r.x+aw,f.y,f.x+f.w-r.x-aw,f.h))
                    if(r.y>f.y+E && r.y<f.y+f.h-E) next.add(Rect(f.x,f.y,f.w,r.y-f.y))
                    if(r.y+ah<f.y+f.h-E) next.add(Rect(f.x,r.y+ah,f.w,f.y+f.h-r.y-ah))
                }
            }
            bin.free=prune(next)
        }
    }
    private fun pack(parts:List<Part>,o:SheetOptions,t:Trial):CutResult {
        val bins=o.remnants.map { makeBin(o,it) }.toMutableList()
        parts.sortedWith(Comparator { a,b -> order(a,b,t.order) }).forEach { p ->
            var chosen:Pair<Bin,Pair<Rect,Orientation>>?=null
            bins.forEach { b -> val fit=bestFit(b,p,o,t.heuristic) ?: return@forEach
                if(chosen==null || compare(score(fit.first,fit.second.w+o.kerf,fit.second.h+o.kerf,t.heuristic)!!,
                    score(chosen!!.second.first,chosen!!.second.second.w+o.kerf,chosen!!.second.second.h+o.kerf,t.heuristic)!!)<0) chosen=b to fit
            }
            if(chosen==null) {
                val b=makeBin(o); val fit=bestFit(b,p,o,t.heuristic)
                    ?: error("Potongan ${p.source.name} tidak muat pada sheet ${b.uw} × ${b.uh} mm.")
                bins.add(b); commit(b,p,fit,o,t)
            } else commit(chosen!!.first,p,chosen!!.second,o,t)
        }
        val used=bins.filter { it.placed.isNotEmpty() }
        val sheets=mutableListOf<CutSheet>()
        var partArea=0.0; var sheetArea=0.0; var usableArea=0.0; var trimLoss=0.0; var kerfLoss=0.0; var remArea=0.0; var waste=0.0
        used.forEachIndexed { index,b ->
            val placements=b.placed.map { q ->
                CutPlacement(q.part.id,q.part.source.id,q.part.source.name,q.part.instance,q.part.source.width,q.part.source.length,
                    q.orientation.w,q.orientation.h,q.orientation.rotated,q.x+b.left,q.y+b.top,q.x,q.y,q.aw,q.ah,
                    q.part.source.grain,q.part.source.edgeBanding,q.part.source.notes)
            }
            for(i in placements.indices) for(j in i+1 until placements.size) {
                val a=placements[i]; val c=placements[j]
                check(!overlap(Rect(a.x,a.y,a.width,a.length),Rect(c.x,c.y,c.width,c.length))) { "Validasi gagal: potongan bertumpuk." }
                check(!overlap(Rect(a.allocX,a.allocY,a.allocWidth,a.allocHeight),Rect(c.allocX,c.allocY,c.allocWidth,c.allocHeight))) { "Validasi gagal: jarak kerf tidak terpenuhi." }
            }
            val allocated=b.placed.sumOf { q -> max(0.0,min(q.aw,b.uw-q.x))*max(0.0,min(q.ah,b.uh-q.y)) }
            val actual=placements.sumOf { it.width*it.length }
            val candidates=b.free.map { r ->
                FreeRectangle(r.x+b.left,r.y+b.top,max(0.0,r.w-(if(r.x+r.w>=b.uw+o.kerf-E)o.kerf else 0.0)),
                    max(0.0,r.h-(if(r.y+r.h>=b.uh+o.kerf-E)o.kerf else 0.0)))
            }.filter { it.width>=o.remnantMin && it.height>=o.remnantMin }.sortedByDescending { it.width*it.height }
            val selected=mutableListOf<FreeRectangle>()
            candidates.forEach { c -> if(selected.none { overlap(Rect(c.x,c.y,c.width,c.height),Rect(it.x,it.y,it.width,it.height)) }) selected.add(c) }
            val reusable=selected.sumOf { it.width*it.height }
            val usable=b.uw*b.uh; val sheet=b.sw*b.sh; val trim=sheet-usable
            val kLoss=allocated-actual; val unusable=max(0.0,usable-allocated-reusable)
            partArea+=actual; sheetArea+=sheet; usableArea+=usable; trimLoss+=trim; kerfLoss+=kLoss; remArea+=reusable; waste+=unusable
            sheets.add(CutSheet(index+1,b.source,b.remnantId,b.sw,b.sh,b.left,b.top,b.uw,b.uh,placements,b.cuts.toList(),selected,actual,kLoss,reusable,unusable))
        }
        check(placementsCount(sheets)==parts.size) { "Validasi gagal: jumlah potongan tidak sesuai." }
        val stock=used.count { it.source=="stock" }; val rem=used.size-stock
        val result=CutResult(sheets,CutTotals(partArea,sheetArea,usableArea,trimLoss,kerfLoss,remArea,waste,
            if(usableArea>0)partArea/usableArea*100 else 0.0,stock,rem,used.size,stock*o.price),
            if(t.guillotine)"Guillotine" else "MaxRects",o.mode,parts.size)
        return result
    }
    private fun placementsCount(s:List<CutSheet>)=s.sumOf { it.placements.size }
    private fun objective(r:CutResult,mode:String):List<Double> {
        val rotated=r.sheets.sumOf { s -> s.placements.count { it.rotated } }.toDouble()
        val waste=r.totals.unusableWaste+r.totals.kerfLoss
        val distance=r.sheets.sumOf { s -> s.placements.sumOf { it.x+it.y } }
        return when(mode) {
            "waste" -> listOf(waste,r.sheets.size.toDouble(),rotated,distance)
            "grain" -> listOf(rotated,r.sheets.size.toDouble(),waste,distance)
            else -> listOf(r.sheets.size.toDouble(),waste,rotated,distance)
        }
    }
    private fun compareObjective(a:CutResult,b:CutResult,mode:String)=compare(objective(a,mode),objective(b,mode))
}
