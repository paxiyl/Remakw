import dev.slinky.client.FixedWidth;
import dev.slinky.client.render.ProfileMath;
import java.util.*;
public class FW { public static void main(String[] a) {
  Random r=new Random(9); int bad=0;
  for (int i=0;i<500000;i++){ long x=r.nextLong(), y=r.nextLong();
    if (FixedWidth.unsignedMultiplyHigh(x,y)!=Math.unsignedMultiplyHigh(x,y)) { if (bad++<3) System.out.println("umh "+x+" "+y); }
    if (FixedWidth.signedMultiplyHigh(x,y)!=Math.multiplyHigh(x,y)) { if (bad++<3) System.out.println("smh "+x+" "+y); } }
  for (long s : new long[]{0,1,59,86399,86400,86401,172799,172800,1000000,31536000L,-5}) { long d=ProfileMath.days(s); if (d!=Math.floorDiv(s,86400L) && s>=0) {bad++; System.out.println("days "+s+" "+d);} }
  for (int i=0;i<200000;i++){ long age=Math.abs(r.nextLong())%(4000L*86400); long now=133000000000000000L, mod=now-age*10_000_000L-r.nextInt(10_000_000); long got=ProfileMath.ageSeconds(now,mod); long exp=(now-mod)/10_000_000L; if (got!=exp){ if (bad++<5) System.out.println("age "+age+" got "+got+" exp "+exp);} }
  System.out.println("bad="+bad); } }
