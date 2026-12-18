package com.elcarlot.elcarlotcutpro

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CutOptimizerTest {
    @Test
    fun placesAllPartsWithoutOverlapOnOneSheet() {
        val parts = listOf(
            CutPart("a","Side",400.0,600.0,2),
            CutPart("b","Shelf",500.0,300.0,2)
        )
        val result = CutOptimizer.optimize(parts,SheetOptions(sheetWidth=1220.0,sheetLength=2440.0,kerf=3.0))
        assertEquals(4,result.partsPlaced)
        assertEquals(4,result.sheets.sumOf { it.placements.size })
        result.sheets.forEach { sheet ->
            for (i in sheet.placements.indices) for (j in i+1 until sheet.placements.size) {
                val a=sheet.placements[i]; val b=sheet.placements[j]
                val separated = a.x+a.width <= b.x+1e-6 || b.x+b.width <= a.x+1e-6 ||
                    a.y+a.length <= b.y+1e-6 || b.y+b.length <= a.y+1e-6
                assertTrue("parts overlap on sheet ${sheet.number}",separated)
            }
        }
    }

    @Test
    fun rotatesPartWhenRequiredToFit() {
        val part=CutPart("rot","Tall panel",300.0,900.0,1,rotationAllowed=true)
        val result=CutOptimizer.optimize(listOf(part),SheetOptions(sheetWidth=850.0,sheetLength=500.0,kerf=2.0))
        assertEquals(1,result.partsPlaced)
        assertTrue(result.sheets.single().placements.single().rotated)
    }

    @Test(expected=IllegalArgumentException::class)
    fun rejectsPartThatCannotFit() {
        CutOptimizer.optimize(
            listOf(CutPart("large","Oversize",2000.0,3000.0)),
            SheetOptions(sheetWidth=1220.0,sheetLength=2440.0)
        )
    }
}
