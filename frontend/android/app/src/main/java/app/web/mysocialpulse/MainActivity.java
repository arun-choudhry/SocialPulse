package app.web.mysocialpulse;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int REQ_NOTIFICATIONS = 1001;
    private SwipeRefreshLayout swipeRefresh;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            setupNativePullToRefresh(webView);
        }
        requestNotificationPermissionOnFirstStart();
    }

    private void setupNativePullToRefresh(WebView webView) {
        ViewGroup parent = (ViewGroup) webView.getParent();
        if (parent == null || parent instanceof SwipeRefreshLayout) return;

        int index = parent.indexOfChild(webView);
        ViewGroup.LayoutParams lp = webView.getLayoutParams();
        parent.removeView(webView);

        swipeRefresh = new SwipeRefreshLayout(this);
        swipeRefresh.setColorSchemeColors(Color.parseColor("#6D4AFF"), Color.parseColor("#8B6CF6"));
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor("#181622"));
        swipeRefresh.addView(webView, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        swipeRefresh.setOnChildScrollUpCallback((parentLayout, child) -> webView.getScrollY() > 2);

        webView.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void finishRefresh() {
                runOnUiThread(() -> {
                    if (swipeRefresh != null) swipeRefresh.setRefreshing(false);
                });
            }
        }, "SocialPulseNativePTR");

        swipeRefresh.setOnRefreshListener(() -> {
            String js = "(function(){"
                    + "var done=function(){try{window.SocialPulseNativePTR&&window.SocialPulseNativePTR.finishRefresh();}catch(e){}};"
                    + "var ev=new CustomEvent('socialpulse:ptr-refresh',{cancelable:true,detail:{done:done}});"
                    + "var notCancelled=window.dispatchEvent(ev);"
                    + "if(notCancelled){done();location.reload();}"
                    + "else{setTimeout(done,5000);}"
                    + "})();";
            webView.evaluateJavascript(js, null);
            webView.postDelayed(() -> {
                if (swipeRefresh != null && swipeRefresh.isRefreshing()) {
                    swipeRefresh.setRefreshing(false);
                }
            }, 6000);
        });

        parent.addView(swipeRefresh, index, lp);
    }

    private void requestNotificationPermissionOnFirstStart() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_NOTIFICATIONS
                );
            }
        }
    }
}
