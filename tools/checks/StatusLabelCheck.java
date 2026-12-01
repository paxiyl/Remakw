import com.google.gson.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** Every choice that has an overlay label table must have a label for each option (the overlay indexes the table). */
public class StatusLabelCheck {
    public static void main(String[] a) throws Exception {
        String base = "src/main/resources/assets/slinkysemantic/";
        JsonArray status = new JsonParser().parse(new InputStreamReader(new FileInputStream(base + "StatusMetadata.json"), StandardCharsets.UTF_8)).getAsJsonArray();
        JsonArray catalog = new JsonParser().parse(new InputStreamReader(new FileInputStream(base + "MetadataCatalog.json"), StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonArray("modules");
        int bad = 0, checked = 0;
        for (JsonElement e : status) {
            JsonObject row = e.getAsJsonObject();
            if (!row.has("choice") || !row.has("labels")) continue;
            String module = row.get("module").getAsString(), key = row.get("choice").getAsString();
            for (JsonElement c : catalog) {
                JsonObject m = c.getAsJsonObject();
                if (!m.get("module").getAsString().equals(module)) continue;
                for (JsonElement s : m.getAsJsonArray("settings")) {
                    JsonObject set = s.getAsJsonObject();
                    if (!set.get("key").getAsString().equals(key) || !set.has("options")) continue;
                    checked++;
                    if (row.getAsJsonArray("labels").size() < set.getAsJsonArray("options").size()) { bad++; System.out.println(module + "." + key + ": " + set.getAsJsonArray("options").size() + " options but " + row.getAsJsonArray("labels").size() + " overlay labels"); }
                }
            }
        }
        System.out.println("bad=" + bad + " (" + checked + " choice tables checked)");
    }
}
