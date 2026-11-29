# Slinky scripting API

Slinky runs OpenB4 scripts. Put a `.java` file in the `scripts` folder (Scripts tab -> Manager -> **Open folder**), then press **Load scripts**. Each script appears as a card on the Scripts tab with the settings it registered.

A script is plain Java: write fields and methods (no `class`, no `import`). The API below is available directly. Events are plain methods:

`onLoad()` `onEnable()` `onDisable()` `onPreUpdate()` `onPreMotion(PlayerState)` `onPostMotion()` `onPrePlayerInput(MovementInput)` `onPostPlayerInput()` `onChat(String, byte)` `onKey(String, int, boolean, boolean)` `onMouse(int, boolean, int, int)` `onRenderTick(float)` `onRenderWorld(float)` `onWorldJoin(Entity)` `onGuiUpdate(String, boolean)` `onPacketSent(CPacket)` `onPacketReceived(SPacket)` `getRotations(float, float)` `getMovementYaw(float)`

Rules: file names are at most 14 characters (letters, digits, `_`, `-`); names starting with `_` are skipped; `scriptName` holds the script's own name.

## Reference

### `client`
- `static Entity getPlayer()`
- `static Object[] raycastBlock(double d)`
- `static Object[] raycastBlock(double d, float f, float f2)`
- `static Object[] raycastEntity(double d)`
- `static Object[] raycastEntity(double d, float f, float f2)`
- `static String debug(String string)`
- `static String getDirection()`
- `static String getScreen()`
- `static String getServerDirection(PlayerState playerState)`
- `static String getServerIP()`
- `static String getUser()`
- `static String getVersion()`
- `static Vec3 getMotion()`
- `static boolean allowEditing()`
- `static boolean allowFlying()`
- `static boolean canPlaceBlock(ItemStack held, Vec3 support, String face)`
- `static boolean canSeeEntity(Entity entity)`
- `static boolean inFocus()`
- `static boolean isCreative()`
- `static boolean isDiagonal()`
- `static boolean isEnemy(String string)`
- `static boolean isFacingDiagonal()`
- `static boolean isFlying()`
- `static boolean isFriend(String string)`
- `static boolean isJump()`
- `static boolean isMovementFixActive()`
- `static boolean isMoving()`
- `static boolean isRiding()`
- `static boolean isRotationActive()`
- `static boolean isSingleplayer()`
- `static boolean isSneak()`
- `static boolean placeBlock(Vec3 vec3, String string, Vec3 vec32)`
- `static boolean runForgeCommand(String string)`
- `static boolean runRavenCommand(String string)`
- `static boolean sleep(long l)`
- `static float getForward()`
- `static float getRenderArmPitch()`
- `static float getStrafe()`
- `static float[] getRotations(Vec3 vec3)`
- `static float[] getRotationsToBlock(Vec3 vec3)`
- `static float[] getRotationsToBlock(Vec3 vec3, String string)`
- `static float[] getRotationsToEntity(Entity entity)`
- `static int getFPS()`
- `static int getUID()`
- `static int timeTag()`
- `static int[] getDisplaySize()`
- `static long getFreeMemory()`
- `static long getMaxMemory()`
- `static long getTotalMemory()`
- `static long nanoTime()`
- `static long time()`
- `static void addEnemy(String string)`
- `static void addFriend(String string)`
- `static void async(Runnable runnable)`
- `static void attack(Entity entity)`
- `static void chat(String string)`
- `static void closeScreen()`
- `static void disableMovementFix()`
- `static void dropItem(boolean bl)`
- `static void enableMovementFix()`
- `static void jump()`
- `static void log(Object object)`
- `static void multiplyMotion(double d)`
- `static void playSound(String string, float f, float f2)`
- `static void pling()`
- `static void print(Object object)`
- `static void processPacket(SPacket sPacket)`
- `static void removeEnemy(String string)`
- `static void removeFriend(String string)`
- `static void removePotionEffect(int n)`
- `static void sendPacket(CPacket cPacket)`
- `static void sendPacketNoEvent(CPacket cPacket)`
- `static void setFlying(boolean bl)`
- `static void setForward(float f)`
- `static void setJump(boolean bl)`
- `static void setMotion(Vec3 vec3)`
- `static void setMotion(double d, double d2, double d3)`
- `static void setRenderArmPitch(float f)`
- `static void setRotations(float yaw, float pitch)`
- `static void setSneak(boolean bl)`
- `static void setSpeed(double d)`
- `static void setSpeedForward(double d)`
- `static void setSprinting(boolean bl)`
- `static void setStrafe(float f)`
- `static void setTabName(String string, String string2)`
- `static void setTimer(double d)`
- `static void swing()`
- `static void swingReset()`

### `modules`
- `static Entity getAimAssistTarget()`
- `static Entity getBacktrackTarget()`
- `static Entity getKillAuraTarget()`
- `static Entity getLagRangeTarget()`
- `static Map<String, List<String>> getCategories()`
- `static Map<String, Object> getSettings(String string)`
- `static String getSliderString(String string, String string2)`
- `static Vec3 getBedAuraPosition()`
- `static Vec3 getWhitelistedBedPos()`
- `static boolean getButton(String string, String string2)`
- `static boolean getKeyPressed(String script, String name)`
- `static boolean isEnabled(String string)`
- `static boolean isHidden(String string)`
- `static boolean isScaffolding()`
- `static boolean isTowering()`
- `static double getSlider(String string, String string2)`
- `static double getSliderInterval(String string, String string2)`
- `static double getSliderMax(String string, String string2)`
- `static double getSliderMin(String string, String string2)`
- `static float[] getBedAuraProgress()`
- `static int getColor(String script, String name)`
- `static int getKey(String script, String name)`
- `static void disable(String string)`
- `static void enable(String string)`
- `static void registerButton(String group, String name, boolean bl)`
- `static void registerButton(String string, boolean bl)`
- `static void registerColor(String group, String name, int r, int g, int b)`
- `static void registerDescription(String string)`
- `static void registerGroup(String string)`
- `static void registerKey(String group, String name, int key)`
- `static void registerSlider(String group, String name, String suffix, double d, double d2, double d3, double d4)`
- `static void registerSlider(String group, String name, String suffix, int n, String[] stringArray)`
- `static void registerSlider(String name, int n, String[] stringArray)`
- `static void registerSlider(String name, int n, int min, int max, int interval)`
- `static void registerSlider(String string, String string2, double d, double d2, double d3, double d4)`
- `static void registerSlider(String string, String string2, int n, String[] stringArray)`
- `static void setButton(String string, String string2, boolean bl)`
- `static void setSlider(String string, String string2, double d)`

### `world`
- `static Block getBlockAt(Vec3 vec3)`
- `static Block getBlockAt(int n, int n2, int n3)`
- `static Entity getEntityById(int n)`
- `static List<Entity> getEntities()`
- `static List<Entity> getPlayerEntities()`
- `static List<NetworkPlayer> getNetworkPlayers()`
- `static List<String> getScoreboard()`
- `static List<TileEntity> getTileEntities()`
- `static Map<String, List<String>> getTeams()`
- `static String getDimension()`
- `static String getMode()`
- `static String getSubtitleText()`
- `static String getTabFooter()`
- `static String getTabHeader()`
- `static String getTitleText()`
- `static boolean exists()`
- `static boolean isValidEntity(Entity entity)`
- `static void clearTitleText()`
- `static void displayTitleText(String string, String string2, int n, int n2, int n3)`
- `static void playSound(String name, float volume, float pitch, double x, double y, double z)`

### `render`
- `static Vec3 getPosition()`
- `static Vec3 worldToScreen(Vec3 vec3, int n, float f)`
- `static Vec3 worldToScreen(double d, double d2, double d3, int n, float f)`
- `static boolean isInView(Entity entity)`
- `static boolean isInView(double d, double d2, double d3, double d4, double d5, double d6)`
- `static double[] getRotations()`
- `static int getFontHeight()`
- `static int getFontWidth(String string)`
- `static int getThemeRGB(String string)`
- `static void block(Vec3 vec3, int n, boolean bl, boolean bl2)`
- `static void block(int n, int n2, int n3, int n4, boolean bl, boolean bl2)`
- `static void draw3DPolygon(Vec3 vec3, double d, int n, double d2, int n2)`
- `static void draw3DPolygon(double d, double d2, double d3, double d4, int n, double d5, int n2)`
- `static void drawBeam(Vec3 vec3, double d, double d2, int n, float f)`
- `static void drawBeam(double d, double d2, double d3, double d4, double d5, int n, float f)`
- `static void entity(Entity entity, int n, float f, boolean bl, boolean bl2)`
- `static void entityGui(Entity entity, int n, int n2, float f, float f2, int n3)`
- `static void image(Image image, float f, float f2, float f3, float f4)`
- `static void item(ItemStack itemStack, float f, float f2, float f3)`
- `static void line2D(double d, double d2, double d3, double d4, float f, int n)`
- `static void line3D(Vec3 vec3, Vec3 vec32, float f, int n)`
- `static void line3D(double d, double d2, double d3, double d4, double d5, double d6, float f, int n)`
- `static void rect(float f, float f2, float f3, float f4, int n)`
- `static void roundedRect(float f, float f2, float f3, float f4, float f5, int n)`
- `static void showGui()`
- `static void text(String string, float f, float f2, float f3, int n, boolean bl)`
- `static void text2d(String string, float f, float f2, float f3, int n, boolean bl)`
- `static void tracer(Entity entity, float f, int n, float f2)`
- `static void tracer(Vec3 vec3, float f, int n, float f2)`
- `static void tracer(double d, double d2, double d3, float f, int n, float f2)`

### `inventory`
- `static ItemStack getStackInChestSlot(int n)`
- `static ItemStack getStackInSlot(int n)`
- `static List<String> getBookContents()`
- `static String getChest()`
- `static String getContainer()`
- `static int getChestSize()`
- `static int getSize()`
- `static int getSlot()`
- `static void click(int n, int n2, int n3)`
- `static void open()`
- `static void setSlot(int n)`

### `keybinds`
- `static boolean isKeyDown(int n)`
- `static boolean isMouseDown(int n)`
- `static boolean isPressed(String string)`
- `static int getKeyCode(String string)`
- `static int getKeycode(String string)`
- `static int[] getMousePosition()`
- `static void leftClick()`
- `static void rightClick()`
- `static void setPressed(String string, boolean bl)`

### `util`
- field `String colorSymbol`
- `static String color(String string)`
- `static String decodeb64(String string)`
- `static String encodeb64(String string)`
- `static String strip(String string)`
- `static double randomDouble(double d, double d2)`
- `static double round(double d, int n)`
- `static int randomInt(int n, int n2)`

### `bridge`
- `static Object get(String string)`
- `static Object remove(String string)`
- `static boolean has(String string)`
- `static void add(String string)`
- `static void add(String string, Object object)`
- `static void clear()`

### `config`
- `static String get(String string)`
- `static String getDirectory()`
- `static boolean set(String string, String string2)`

### `Json`
- `Json object()`
- `Json object(String string)`
- `List<Json> array()`
- `List<Json> array(String string)`
- `Map<String, Json> map()`
- `String get(String string)`
- `String get(String string, String string2)`
- `String string()`
- `String toString()`
- `boolean equals(Json json)`
- `boolean exists()`

### `gl`
- `static boolean bindTexture(String string)`
- `static int getBoundTexture()`
- `static void alpha(boolean bl)`
- `static void begin(int n)`
- `static void bindTextureId(int n)`
- `static void blend(boolean bl)`
- `static void color(double d, double d2, double d3, double d4)`
- `static void color(float f, float f2, float f3, float f4)`
- `static void color(int n)`
- `static void color(int n, int n2, int n3, int n4)`
- `static void colorMask(boolean bl, boolean bl2, boolean bl3, boolean bl4)`
- `static void cull(boolean bl)`
- `static void depth(boolean bl)`
- `static void depthFunc(int n)`
- `static void depthMask(boolean bl)`
- `static void disable(int n)`
- `static void disableItemLighting()`
- `static void enable(int n)`
- `static void enableItemLighting(boolean bl)`
- `static void end()`
- `static void lighting(boolean bl)`
- `static void lineSmooth(boolean bl)`
- `static void lineWidth(double d)`
- `static void lineWidth(float f)`
- `static void normal(double d, double d2, double d3)`
- `static void normal(float f, float f2, float f3)`
- `static void polygonOffset(boolean bl)`
- `static void polygonOffset(float f, float f2)`
- `static void pop()`
- `static void push()`
- `static void resetColor()`
- `static void rotate(double d, double d2, double d3, double d4)`
- `static void rotate(float f, float f2, float f3, float f4)`
- `static void scale(double d, double d2, double d3)`
- `static void scale(float f, float f2, float f3)`
- `static void scissor(boolean bl)`
- `static void scissor(int n, int n2, int n3, int n4)`
- `static void texCoord2(double d, double d2)`
- `static void texCoord2(float f, float f2)`
- `static void texture2d(boolean bl)`
- `static void translate(double d, double d2, double d3)`
- `static void translate(float f, float f2, float f3)`
- `static void vertex2(double d, double d2)`
- `static void vertex2(float f, float f2)`
- `static void vertex3(double d, double d2, double d3)`
- `static void vertex3(float f, float f2, float f3)`

### `Entity`
- field `String type`
- field `boolean isLiving`
- field `boolean isPlayer`
- field `boolean isUser`
- field `int entityId`
- `ItemStack getArmorInSlot(int n)`
- `ItemStack getHeldItem()`
- `List<Object[]> getPotionEffects()`
- `NetworkPlayer getNetworkPlayer()`
- `String getDisplayName()`
- `String getFacing()`
- `String getName()`
- `String getUUID()`
- `String toString()`
- `Vec3 getBlockPosition()`
- `Vec3 getLastPosition()`
- `Vec3 getMotion()`
- `Vec3 getPosition()`
- `boolean isBurning()`
- `boolean isCollided()`
- `boolean isCollidedHorizontally()`
- `boolean isCollidedVertically()`
- `boolean isConsuming()`
- `boolean isDead()`
- `boolean isHoldingBlock()`
- `boolean isHoldingSword()`
- `boolean isHoldingWeapon()`
- `boolean isInLava()`
- `boolean isInLiquid()`
- `boolean isInWater()`
- `boolean isInvisible()`
- `boolean isOnEdge()`
- `boolean isOnLadder()`
- `boolean isRiding()`
- `boolean isSleeping()`
- `boolean isSneaking()`
- `boolean isSprinting()`
- `boolean isSwinging()`
- `boolean isUsingItem()`
- `boolean onGround()`
- `double distanceToGround()`
- `double getBPS()`
- `double getSpeed()`
- `float getAbsorption()`
- `float getEyeHeight()`
- `float getFallDistance()`
- `float getHealth()`
- `float getHeight()`
- `float getMaxHealth()`
- `float getMoveAttribute()`
- `float getPitch()`
- `float getPrevPitch()`
- `float getPrevYaw()`
- `float getWidth()`
- `float getYaw()`
- `int getHurtTime()`
- `int getMaxHurtTime()`
- `int getStackSize()`
- `int getSwingProgress()`
- `int getTicksExisted()`
- `static Entity protected_of(net.minecraft.entity.Entity entity)`
- `void setPitch(float f)`
- `void setPosition(Vec3 vec3)`
- `void setPosition(double d, double d2, double d3)`
- `void setPrevPitch(float f)`
- `void setPrevYaw(float f)`
- `void setYaw(float f)`

### `Vec3`
- field `double x`
- field `double y`
- field `double z`
- `String toString()`
- `Vec3 ceil()`
- `Vec3 floor()`
- `Vec3 inverse()`
- `Vec3 offset(Vec3 vec3)`
- `Vec3 offset(double d, double d2, double d3)`
- `Vec3 translate(Vec3 vec3)`
- `Vec3 translate(double d, double d2, double d3)`
- `boolean equals(Object object)`
- `double distanceTo(Vec3 vec3)`
- `double distanceToSq(Vec3 vec3)`
- `int hashCode()`

### `ItemStack`
- field `String displayName`
- field `String name`
- field `String type`
- field `boolean isBlock`
- field `int durability`
- field `int maxDurability`
- field `int maxStackSize`
- field `int meta`
- field `int stackSize`
- `List<Object[]> getEnchantments()`
- `List<String> getTooltip()`
- `String toString()`

### `Block`
- field `String name`
- field `String type`
- field `boolean interactable`
- field `double height`
- field `double length`
- field `double width`
- field `int variant`
- `String toString()`

### `TileEntity`
- field `String name`
- field `String type`
- `Object[] getSkullData()`
- `String toString()`
- `Vec3 getPosition()`

### `NetworkPlayer`
- `String getCape()`
- `String getDisplayName()`
- `String getName()`
- `String getSkinData()`
- `String getUUID()`
- `String toString()`
- `int getPing()`

### `PlayerState`
- field `boolean isSneaking`
- field `boolean isSprinting`
- field `boolean onGround`
- field `double x`
- field `double y`
- field `double z`
- field `float pitch`
- field `float yaw`
- `Object[] asArray()`

### `MovementInput`
- field `boolean jump`
- field `boolean sneak`
- field `float forward`
- field `float strafe`

### `Simulation`
- `Vec3 getPosition()`
- `static Simulation create()`
- `void setForward(float f)`
- `void setSneak(boolean bl)`
- `void setStrafe(float f)`
- `void tick()`

### `Image`
- `String toString()`
- `boolean isLoaded()`
- `float[] getDimensions()`

## Notes

- Scripts compile with the JDK compiler. On a runtime without a JDK (some mobile launchers), the client uses the Eclipse compiler (ecj) packed inside it at build time (`dev/slinky/script/ecj.jar`), or an `ecj*.jar` you drop into the `lib` folder next to `scripts`.
- Script cards are not saved: settings, keybinds and enabled state reset when the client restarts or scripts are reloaded.
- Features that Slinky does not have (KillAura/Lag Range/Backtrack targets, bed aura, shader blur/bloom, anti-cheat flags, BedWars alerts, IRC) answer with neutral values (`null`, `false`, `0`) or do nothing, so scripts that touch them still load and run.
- `client.setRotations` changes what the server sees for the next motion packets; the camera is not moved, so movement stays relative to your real view and "movement fix" is just a flag.
- Example: see `ExampleScript.java.txt`.
