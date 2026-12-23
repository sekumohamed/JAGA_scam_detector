package my.jaga.companion.analysis

/** Character classes shared by every step. Kept identical to analysis/jaga/text.py. */
internal object Text {
    val ZERO_WIDTH = setOf(0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF, 0x00AD, 0x180E)

    val WHITESPACE: Set<Int> = setOf(9, 10, 11, 12, 13, 32, 0x85, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000) +
        (0x2000 until 0x200B)

    /** Look-alike letters mapped to Latin (REQ-ML-03). Applied after NFKC, before lower-casing. */
    val HOMOGLYPHS: Map<Int, Int> = mapOf(
        // Cyrillic
        0x0430 to 'a', 0x0435 to 'e', 0x043E to 'o', 0x0440 to 'p', 0x0441 to 'c', 0x0443 to 'y', 0x0445 to 'x',
        0x0456 to 'i', 0x0458 to 'j', 0x0455 to 's', 0x0501 to 'd', 0x04CF to 'l', 0x043A to 'k', 0x043C to 'm', 0x0442 to 't', 0x043D to 'h',
        0x0410 to 'A', 0x0412 to 'B', 0x0415 to 'E', 0x041A to 'K', 0x041C to 'M', 0x041D to 'H', 0x041E to 'O', 0x0420 to 'P',
        0x0421 to 'C', 0x0422 to 'T', 0x0425 to 'X', 0x0423 to 'Y', 0x0406 to 'I', 0x0408 to 'J', 0x0405 to 'S',
        // Greek
        0x03BF to 'o', 0x03B1 to 'a', 0x03BD to 'v', 0x03B9 to 'i', 0x03BA to 'k', 0x03C1 to 'p', 0x03C4 to 't', 0x03C5 to 'u',
        0x039F to 'O', 0x0391 to 'A', 0x0392 to 'B', 0x0395 to 'E', 0x0397 to 'H', 0x0399 to 'I', 0x039A to 'K', 0x039C to 'M',
        0x039D to 'N', 0x03A1 to 'P', 0x03A4 to 'T', 0x03A7 to 'X', 0x03A5 to 'Y', 0x0396 to 'Z',
    ).mapValues { it.value.code }

    /** Digits and symbols used as letters inside words ("acc0unt", "p@y"). */
    val LEET: Map<Int, Int> = mapOf('0' to 'o', '1' to 'i', '3' to 'e', '4' to 'a', '5' to 's', '7' to 't', '@' to 'a', '$' to 's')
        .entries.associate { it.key.code to it.value.code }

    val SPACED_SEPARATORS = setOf(' '.code, '.'.code, '-'.code, '_'.code, '*'.code)

    /** Sentence ends: a negation in an earlier sentence does not block a rule. */
    val TERMINATORS = setOf('.'.code, '!'.code, '?'.code, '\n'.code, 0x3002, 0xFF01, 0xFF1F)

    private val WORD_TYPES = setOf(
        Character.UPPERCASE_LETTER, Character.LOWERCASE_LETTER, Character.TITLECASE_LETTER,
        Character.MODIFIER_LETTER, Character.OTHER_LETTER,
        Character.NON_SPACING_MARK, Character.ENCLOSING_MARK, Character.COMBINING_SPACING_MARK,
        Character.DECIMAL_DIGIT_NUMBER, Character.LETTER_NUMBER, Character.OTHER_NUMBER,
    ).map { it.toInt() }.toSet()

    /** Letter, mark or number: Unicode categories L*, M*, N*. */
    fun isWord(cp: Int) = Character.getType(cp) in WORD_TYPES

    fun isCjk(cp: Int) = cp in 0x3040..0x30FF || cp in 0x3400..0x4DBF || cp in 0x4E00..0x9FFF ||
        cp in 0xF900..0xFAFF || cp in 0x20000..0x2FFFF

    fun isAsciiLower(cp: Int) = cp in 0x61..0x7A
    fun isAsciiLetter(cp: Int) = cp in 0x61..0x7A || cp in 0x41..0x5A

    fun asciiLower(s: String): String = buildString(s.length) {
        for (c in s) append(if (c in 'A'..'Z') c + 32 else c)
    }

    fun codePoints(s: String): IntArray = s.codePoints().toArray()
    fun string(cps: IntArray, from: Int = 0, to: Int = cps.size) = String(cps, from, to - from)
}
