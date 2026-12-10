package com.zubaircodes.parkingescapemania

import android.app.Activity
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.FrameLayout
import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback

class GameBridge(
    private val activity: Activity,
    private val webView: WebView,
    private val bannerContainer: FrameLayout
) {
    private var bannerView: AdView? = null
    private var interstitialAd: InterstitialAd? = null
    private var rewardedAd: RewardedAd? = null
    private var isRewardedShowing = false

    fun preloadAds() {
        loadInterstitial()
        loadRewarded()
    }

    private fun loadInterstitial() {
        val adUnitId = activity.getString(R.string.admob_interstitial_id)
        InterstitialAd.load(
            activity,
            adUnitId,
            AdRequest.Builder().build(),
            object : InterstitialAdLoadCallback() {
                override fun onAdLoaded(ad: InterstitialAd) {
                    interstitialAd = ad
                }

                override fun onAdFailedToLoad(error: LoadAdError) {
                    interstitialAd = null
                }
            }
        )
    }

    private fun loadRewarded() {
        val adUnitId = activity.getString(R.string.admob_rewarded_id)
        RewardedAd.load(
            activity,
            adUnitId,
            AdRequest.Builder().build(),
            object : RewardedAdLoadCallback() {
                override fun onAdLoaded(ad: RewardedAd) {
                    rewardedAd = ad
                }

                override fun onAdFailedToLoad(error: LoadAdError) {
                    rewardedAd = null
                }
            }
        )
    }

    @JavascriptInterface
    fun showBanner() {
        activity.runOnUiThread {
            if (bannerView == null) {
                val adView = AdView(activity).apply {
                    adUnitId = activity.getString(R.string.admob_banner_id)
                    setAdSize(AdSize.BANNER)
                    adListener = object : AdListener() {
                        override fun onAdLoaded() {
                            val heightDp = 50
                            dispatchBannerEvent(true, heightDp)
                        }

                        override fun onAdFailedToLoad(error: LoadAdError) {
                            dispatchBannerEvent(false, 0)
                        }
                    }
                }
                bannerContainer.removeAllViews()
                bannerContainer.addView(adView)
                bannerView = adView
                adView.loadAd(AdRequest.Builder().build())
            }
            bannerContainer.visibility = View.VISIBLE
        }
    }

    @JavascriptInterface
    fun hideBanner() {
        activity.runOnUiThread {
            bannerContainer.visibility = View.GONE
            dispatchBannerEvent(false, 0)
        }
    }

    @JavascriptInterface
    fun showInterstitial(callbackId: String) {
        activity.runOnUiThread {
            val ad = interstitialAd
            if (ad == null) {
                resolveJsPromise(callbackId, "true")
                loadInterstitial()
                return@runOnUiThread
            }
            ad.fullScreenContentCallback = object : FullScreenContentCallback() {
                override fun onAdDismissedFullScreenContent() {
                    interstitialAd = null
                    resolveJsPromise(callbackId, "true")
                    loadInterstitial()
                }

                override fun onAdFailedToShowFullScreenContent(error: AdError) {
                    interstitialAd = null
                    resolveJsPromise(callbackId, "true")
                    loadInterstitial()
                }
            }
            ad.show(activity)
        }
    }

    @JavascriptInterface
    fun showRewarded(callbackId: String) {
        activity.runOnUiThread {
            if (isRewardedShowing) {
                resolveJsPromise(callbackId, "false")
                return@runOnUiThread
            }
            val ad = rewardedAd
            if (ad == null) {
                resolveJsPromise(callbackId, "false")
                loadRewarded()
                return@runOnUiThread
            }
            isRewardedShowing = true
            var rewardGranted = false
            ad.fullScreenContentCallback = object : FullScreenContentCallback() {
                override fun onAdDismissedFullScreenContent() {
                    isRewardedShowing = false
                    rewardedAd = null
                    resolveJsPromise(callbackId, if (rewardGranted) "true" else "false")
                    loadRewarded()
                }

                override fun onAdFailedToShowFullScreenContent(error: AdError) {
                    isRewardedShowing = false
                    rewardedAd = null
                    resolveJsPromise(callbackId, "false")
                    loadRewarded()
                }
            }
            ad.show(activity) {
                rewardGranted = true
            }
        }
    }

    @JavascriptInterface
    fun exitApp() {
        activity.runOnUiThread {
            activity.finish()
        }
    }

    private fun dispatchBannerEvent(visible: Boolean, height: Int) {
        val js = "window.dispatchEvent(new CustomEvent('gamebridge:banner',{detail:{visible:$visible,height:$height}}));"
        webView.evaluateJavascript(js, null)
    }

    private fun resolveJsPromise(callbackId: String, result: String) {
        val js = "window.__gbResolve && window.__gbResolve('$callbackId', $result);"
        webView.evaluateJavascript(js, null)
    }

    fun getBootstrapJs(): String {
        return """
            (function() {
              const pending = {};
              let seq = 0;
              window.__gbResolve = function(id, val) {
                if (pending[id]) {
                  pending[id](val);
                  delete pending[id];
                }
              };
              window.GameBridge = {
                isNative: true,
                showBanner: function() { AndroidBridge.showBanner(); },
                hideBanner: function() { AndroidBridge.hideBanner(); },
                showInterstitial: function() {
                  return new Promise(function(resolve) {
                    const id = 'i_' + (++seq);
                    pending[id] = function() { resolve(); };
                    AndroidBridge.showInterstitial(id);
                  });
                },
                showRewarded: function() {
                  return new Promise(function(resolve) {
                    const id = 'r_' + (++seq);
                    pending[id] = function(ok) { resolve(Boolean(ok)); };
                    AndroidBridge.showRewarded(id);
                  });
                },
                exitApp: function() { AndroidBridge.exitApp(); },
                config: {
                  adsEnabled: true,
                  interstitialEvery: 3,
                  interstitialMinGapSec: 90,
                  firstInterstitialLevel: 3
                }
              };
            })();
        """.trimIndent()
    }
}
