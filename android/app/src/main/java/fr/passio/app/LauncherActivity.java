package fr.passio.app;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;

/** Ouvre PASSIO en plein écran. Tout le reste vient d'android-browser-helper. */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android 8.0 plante si une activité translucide fixe son orientation.
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
    }
}
