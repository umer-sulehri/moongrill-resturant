package pk.moongrill.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.app.DownloadManager;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** A window for Moon Grill. Nothing is kept here: it opens the same live system as the website. */
public class MainActivity extends Activity {
    private static final String SETUP = "file:///android_asset/setup.html";
    /** The setup page sends what was typed to this made-up address. It is caught below and never leaves the phone. */
    private static final String SAVE = "https://setup.invalid/";
    private static final int PICK_FILE = 1;

    private WebView web;
    private SharedPreferences saved;
    private ValueCallback<Uri[]> fileAnswer;
    private Uri photo;
    private boolean clearHistory;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        saved = getSharedPreferences("settings", Context.MODE_PRIVATE);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " MoonGrillApp/1.0.0");
        web.addJavascriptInterface(new Printer(), "MoonGrillPrinter");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Files());
        web.setDownloadListener((url, agent, disposition, type, size) -> download(url, disposition, type));
        if (!openLink(getIntent())) home();
        askForUpdate();
    }

    /** Colours are missing in web windows older than version 111 (2023). The Play Store updates them for free. */
    private void askForUpdate() {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(web.getSettings().getUserAgentString());
        if (!m.find() || Integer.parseInt(m.group(1)) >= 111) return;
        new AlertDialog.Builder(this).setTitle("Please update this phone").setMessage("Some colours and buttons will not show well until \"Android System WebView\" is updated. It is free.")
            .setPositiveButton("Update", (d, w) -> openOutside(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")))
            .setNegativeButton("Later", null).show();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openLink(intent);
    }

    private String server() {
        return saved.getString("server", "");
    }

    private void home() {
        clearHistory = true;
        if (server().isEmpty()) showSetup("", "");
        else web.loadUrl(server() + saved.getString("start", "/"));
    }

    private void showSetup(String address, String problem) {
        web.loadUrl(Uri.parse(SETUP).buildUpon().appendQueryParameter("address", address.replace("http://", ""))
            .appendQueryParameter("problem", problem).build().toString());
    }

    /** "192.168.1.104:5173" and "https://moongrill.pk/admin" both become a plain web address, or "". */
    static String clean(String text) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty()) return "";
        if (!t.matches("(?i)^https?://.*")) t = "http://" + t;
        Uri u = Uri.parse(t);
        String host = u.getHost();
        if (host == null || !host.matches("[A-Za-z0-9.-]+") || u.getUserInfo() != null) return "";
        return u.getScheme().toLowerCase() + "://" + host.toLowerCase() + (u.getPort() > 0 ? ":" + u.getPort() : "");
    }

    /** Guests start on the website, staff on their own pages. Nothing else can be asked for. */
    private static String startPage(String wanted) {
        return "/admin".equals(wanted) ? "/admin" : "/";
    }

    /** Opened from the website. Any website could send such a link, so a new address is always asked about first. */
    private boolean openLink(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        if (link == null || !"moongrill".equals(link.getScheme()) || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        String address = clean(link.getQueryParameter("server"));
        String start = startPage(link.getQueryParameter("start"));
        if (address.isEmpty()) return false;
        if (address.equals(server())) {
            save(address, start);
            home();
            return true;
        }
        if (web.getUrl() == null) home();
        new AlertDialog.Builder(this).setTitle("Open Moon Grill?").setMessage("This app will use the address\n" + address.replace("http://", "") + "\n\nIt must be the same as on the Moon Grill page.")
            .setPositiveButton("Open", (d, w) -> connect(address, start)).setNegativeButton("Cancel", null).show();
        return true;
    }

    private void save(String address, String start) {
        saved.edit().putString("server", address).putString("start", start).apply();
    }

    /** Saves the address only after Moon Grill has answered there. */
    private void connect(String address, String start) {
        new Thread(() -> {
            boolean found = false;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(address + "/api/healthz").openConnection();
                c.setConnectTimeout(6000);
                c.setReadTimeout(6000);
                found = c.getResponseCode() == 200;
                c.disconnect();
            } catch (Exception ignored) {
                // The message below covers every reason.
            }
            boolean ok = found;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                if (!ok) {
                    showSetup(address, "Moon Grill was not found at this address. Check the address and the Wi-Fi.");
                    return;
                }
                save(address, start);
                home();
            });
        }).start();
    }

    private boolean isOurs(Uri u) {
        return !server().isEmpty() && clean(u.toString()).equals(server());
    }

    private void openOutside(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        if (!scheme.matches("https?|tel|mailto|sms|whatsapp|geo")) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            say("This phone has no app to open that.");
        }
    }

    private void say(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private void download(String url, String disposition, String type) {
        if (!isOurs(Uri.parse(url))) return;
        String name = URLUtil.guessFileName(url, disposition, type);
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url)).setTitle(name).setMimeType(type)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null) r.addRequestHeader("Cookie", cookie);
        if (Build.VERSION.SDK_INT >= 29) r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        else r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name);
        ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
        say("Saving " + name + ". Pull down from the top to open it.");
    }

    @Override
    public void onBackPressed() {
        String now = web.getUrl();
        if (web.canGoBack() && now != null && !now.startsWith(SETUP)) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // stay signed in after the app is closed
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String now = view.getUrl();
            if (u.toString().startsWith(SAVE) && now != null && now.startsWith(SETUP)) {
                String address = clean(u.getQueryParameter("address"));
                if (address.isEmpty()) showSetup("", "Please type the address, for example 192.168.1.104:5173");
                else connect(address, startPage(u.getQueryParameter("start")));
                return true;
            }
            if (isOurs(u)) return false;
            if (request.isForMainFrame()) openOutside(u);
            return true;
        }

        /** Runs on every page change, so a sign in is kept even if the phone closes the app suddenly. */
        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            CookieManager.getInstance().flush();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (clearHistory) {
                clearHistory = false;
                view.clearHistory();
            }
            // Android's web window has no window.print(), so receipts are sent to the phone's own print screen.
            view.evaluateJavascript("window.print = () => MoonGrillPrinter.print()", null);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && isOurs(request.getUrl()))
                showSetup(server(), "Cannot reach Moon Grill. Check the Wi-Fi, then tap a button below.");
        }
    }

    private class Printer {
        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> ((PrintManager) getSystemService(PRINT_SERVICE))
                .print("Moon Grill", web.createPrintDocumentAdapter("Moon Grill"), new PrintAttributes.Builder().build()));
        }
    }

    /** Choosing a photo or PDF, or taking a new photo of a bill. */
    private class Files extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams params) {
            if (fileAnswer != null) fileAnswer.onReceiveValue(null);
            fileAnswer = answer;
            photo = null;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            String[] types = params.getAcceptTypes();
            if (types.length > 0 && !types[0].isEmpty()) pick.putExtra(Intent.EXTRA_MIME_TYPES, types);
            Intent chooser = Intent.createChooser(pick, "Choose a photo");
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Images.Media.DISPLAY_NAME, "moon-grill-" + System.currentTimeMillis() + ".jpg");
                v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (photo != null)
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION)});
            }
            startActivityForResult(chooser, PICK_FILE);
            return true;
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILE || fileAnswer == null) return;
        Uri chosen = result == RESULT_OK && data != null ? data.getData() : null;
        if (chosen == null && result == RESULT_OK) chosen = photo;
        // No photo was taken: remove the empty place kept for it.
        if (photo != null && !photo.equals(chosen)) getContentResolver().delete(photo, null, null);
        fileAnswer.onReceiveValue(chosen == null ? null : new Uri[] {chosen});
        fileAnswer = null;
        photo = null;
    }
}
