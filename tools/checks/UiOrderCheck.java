/** Loads the GUI layout tables: a contradictory control order between two variants of a module crashes the GUI on open. */
public class UiOrderCheck {
    public static void main(String[] a) throws Throwable {
        try {
            Class.forName("dev.slinky.client.render.InlineModuleSettings");
            System.out.println("ui order ok");
        } catch (Throwable t) {
            Throwable c = t; while (c.getCause() != null) c = c.getCause();
            System.out.println("UI ORDER FAIL: " + c);
        }
    }
}
