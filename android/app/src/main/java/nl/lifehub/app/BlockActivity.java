package nl.lifehub.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** "This app is blocked" */
public class BlockActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        String pkg = getIntent().getStringExtra("pkg"), why = getIntent().getStringExtra("why"), name = pkg;
        try { PackageManager pm = getPackageManager(); name = pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString(); } catch (Exception ignored) {}
        int dp = (int) getResources().getDisplayMetrics().density;
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER); root.setBackgroundColor(Color.parseColor("#0b0607")); root.setPadding(32 * dp, 32 * dp, 32 * dp, 32 * dp);
        TextView icon = new TextView(this); icon.setText("🔒"); icon.setTextSize(64); icon.setGravity(Gravity.CENTER);
        TextView t = new TextView(this); t.setText(name + " is blocked"); t.setTextSize(26); t.setTextColor(Color.WHITE); t.setGravity(Gravity.CENTER);
        TextView s = new TextView(this); s.setText("Focus · " + why + "\nYou've got this 💪"); s.setTextSize(16); s.setTextColor(Color.parseColor("#ff8a95")); s.setGravity(Gravity.CENTER); s.setPadding(0, 14 * dp, 0, 28 * dp);
        Button ok = new Button(this); ok.setText("OK"); ok.setAllCaps(false); ok.setTextSize(18); ok.setTextColor(Color.parseColor("#0b0607"));
        GradientDrawable d = new GradientDrawable(); d.setColor(Color.parseColor("#ff3b4e")); d.setCornerRadius(20 * dp); ok.setBackground(d); ok.setPadding(0, 18 * dp, 0, 18 * dp);
        ok.setOnClickListener(v -> { startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); finish(); });
        root.addView(icon); root.addView(t); root.addView(s); root.addView(ok, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        setContentView(root);
    }
}
