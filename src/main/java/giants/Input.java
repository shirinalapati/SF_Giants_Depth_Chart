package giants;

import com.google.gson.*;
import java.time.LocalDate;
import java.util.*;

/** Reject malformed JSON before it reaches JDBC or roster rules. */
final class Input {
    private Input() {}

    static String text(JsonObject object, String key, String fallback) {
        JsonElement value = object.get(key);
        if (value == null || value.isJsonNull()) return fallback;
        if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString()) {
            throw new IllegalArgumentException("Invalid " + key);
        }
        String result = value.getAsString().strip();
        if (result.length() > 500) throw new IllegalArgumentException(key + " is too long");
        return result;
    }

    static int integer(JsonObject object, String key) {
        try {
            JsonElement value = object.get(key);
            if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()) {
                throw new IllegalArgumentException();
            }
            return value.getAsBigDecimal().intValueExact();
        } catch (RuntimeException error) {
            throw new IllegalArgumentException("Invalid " + key);
        }
    }

    static LocalDate date(JsonObject object, String key) {
        String value = text(object, key, "");
        try {
            LocalDate date = LocalDate.parse(value);
            if (!date.toString().equals(value)) throw new IllegalArgumentException();
            return date;
        } catch (RuntimeException error) {
            throw new IllegalArgumentException("Enter a valid " + (key.equals("endDate") ? "Inactive End Date" : "inactive date") + " (YYYY-MM-DD)");
        }
    }

    static List<Integer> ids(JsonObject object, String key) {
        JsonElement value = object.get(key);
        if (value == null || !value.isJsonArray()) throw new IllegalArgumentException("Invalid player order");
        List<Integer> result = new ArrayList<>();
        for (JsonElement element : value.getAsJsonArray()) {
            JsonObject holder = new JsonObject();
            holder.add("id", element);
            result.add(integer(holder, "id"));
        }
        return result;
    }
}
