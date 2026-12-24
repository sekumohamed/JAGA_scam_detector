package my.jaga.companion.capture

/**
 * Takes other people's names out of a message, in memory, before it is hashed, masked, stored or
 * handed to the web app (TBD-10, D8). The names come from the notification itself and are dropped
 * right after this runs.
 *
 * - Group chats: a leading "Name: " (how some apps show the group member) is removed, and the
 *   sending member's name elsewhere in the text becomes "(name)".
 * - One-to-one chats: a leading "Name: " is removed only when it is exactly the sender's name.
 *   The sender's name is NOT replaced inside the text, because for businesses ("Maybank") the name
 *   is itself a scam signal.
 */
object NameMask {
    const val NAME = "(name)"
    private val PREFIX = Regex("^\\s*([^:\\n]{1,40}?)\\s*:\\s+")
    private val SKIP = setOf("you", "me", "admin", "unknown")

    fun apply(text: CharSequence?, senderLabel: String?, group: Boolean): CharSequence? {
        if (text == null) return null
        var t = text.toString()
        val label = senderLabel?.trim().orEmpty()
        PREFIX.find(t)?.let { m ->
            val who = m.groupValues[1].trim()
            if (group || (label.isNotEmpty() && who.equals(label, ignoreCase = true))) t = t.substring(m.range.last + 1)
        }
        if (group && label.isNotEmpty()) {
            val names = (listOf(label) + label.split(Regex("[\\s@,()]+")))
                .map { it.trim() }
                .filter { it.length >= 3 && it.any(Char::isLetter) && it.lowercase() !in SKIP && !it.all { c -> c.isDigit() || c in "+-() " } }
                .distinct().sortedByDescending { it.length }
            for (n in names) t = Regex("(?<![\\p{L}\\p{N}])" + Regex.escape(n) + "(?![\\p{L}\\p{N}])", RegexOption.IGNORE_CASE).replace(t, NAME)
        }
        return t
    }
}
