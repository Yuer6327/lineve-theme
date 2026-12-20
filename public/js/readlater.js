/**
 * 稍后再读:store + 侧栏渲染(原 ReadLater.astro 内联脚本外置,~5.7KB/页 HTML 减重)。
 * ReadLaterButton.astro 自带 store 兜底创建,两者幂等,执行顺序无关。
 */
(function() {
    // ---- Ensure ReadLaterStore exists (button may not have loaded yet on non-post pages) ----
    if (!window.ReadLaterStore) {
        var STORE_KEY = 'readLater';
        var MAX_ITEMS = 20;

        window.ReadLaterStore = {
            getList: function() {
                try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch(e) { return []; }
            },
            saveList: function(list) {
                try { if (list.length > MAX_ITEMS) list = list.slice(0, MAX_ITEMS); localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch(e) {}
            },
            has: function(slug) {
                return this.getList().some(function(i) { return i.slug === slug; });
            },
            add: function(item) {
                var list = this.getList().filter(function(i) { return i.slug !== item.slug; });
                list.unshift({ slug: item.slug, title: item.title, url: item.url, addedAt: Date.now() });
                this.saveList(list);
            },
            remove: function(slug) {
                var list = this.getList().filter(function(i) { return i.slug !== slug; });
                this.saveList(list);
            },
            renderButton: function() {
                var btn = document.getElementById('read-later-btn');
                if (!btn) return;
                var slug = btn.dataset.slug;
                if (!slug) return;
                if (this.has(slug)) { btn.classList.add('saved'); btn.setAttribute('aria-label', '移除稍后再读'); }
                else { btn.classList.remove('saved'); btn.setAttribute('aria-label', '加入稍后再读'); }
            },
            renderSidebar: function() { renderReadLaterSidebar(); },
            pulseReadLaterCard: function() {
                var widget = document.querySelector('widget-layout[data-id="read-later"]');
                if (!widget) return;
                widget.classList.add('readlater-pulse');
                setTimeout(function() { widget.classList.remove('readlater-pulse'); }, 800);
            }
        };
    }

    // ---- Render sidebar list ----
    // 守卫挂 window：本脚本会被 SwupScriptsPlugin 随切页重执行，闭包变量每次都是新的，
    // 委托监听器会随切页次数累积（点一次触发 N 次）；#read-later-list 在侧栏（容器外）常驻，
    // 监听器绑定一次即可（2026-11 审查 R2-A 指出的既有问题，顺带治理）。
    function renderReadLaterSidebar() {
        var listEl = document.getElementById('read-later-list');
        var widget = document.querySelector('widget-layout[data-id="read-later"]');
        if (!listEl) return;
        var items = window.ReadLaterStore.getList();

        // Event delegation: click to remove & navigate (SPA)
        if (!window.__readLaterListDelegated) {
            window.__readLaterListDelegated = true;
            listEl.addEventListener('click', function(e) {
                var link = e.target.closest('a[data-slug]');
                if (!link) return;
                e.preventDefault();
                var slug = link.dataset.slug;
                var url = link.getAttribute('href');
                if (window.ReadLaterStore) {
                    window.ReadLaterStore.remove(slug);
                    renderReadLaterSidebar();
                }
                if (url) {
                    if (window.swup && window.swup.navigate) {
                        window.swup.navigate(url);
                    } else {
                        window.location.href = url;
                    }
                }
            });
        }

        function timeAgo(ts) {
            var s = Math.floor((Date.now() - ts) / 1000);
            if (s < 60) return '刚刚';
            var m = Math.floor(s / 60);
            if (m < 60) return m + '分钟前';
            var h = Math.floor(m / 60);
            if (h < 24) return h + '小时前';
            var d = Math.floor(h / 24);
            if (d < 30) return d + '天前';
            return Math.floor(d / 30) + '个月前';
        }

        if (items.length === 0) {
            listEl.innerHTML = '';
            if (widget) widget.classList.add('is-empty');
            return;
        }
        if (widget) widget.classList.remove('is-empty');

        listEl.innerHTML = items.map(function(item) {
            return '<a href="' + item.url + '" data-slug="' + item.slug + '" ' +
                'class="read-later-item">' +
                '<span class="read-later-title">' + item.title.replace(/</g, '&lt;') + '</span>' +
                '<span class="read-later-time">' + timeAgo(item.addedAt) + '</span>' +
                '</a>';
        }).join('');
    }

    // ---- Init ----
    function initReadLaterSidebar() {
        renderReadLaterSidebar();
    }

    // ---- Swup integration ----
    function setupSidebarSwup() {
        if (window.__readLaterSidebarSwupRegistered) return;
        window.__readLaterSidebarSwupRegistered = true;

        var setup = function() {
            window.swup.hooks.on('page:view', function() {
                setTimeout(function() {
                    renderReadLaterSidebar();
                }, 50);
            });
        };

        if (window.swup && window.swup.hooks) {
            setup();
        } else {
            document.addEventListener('swup:enable', setup);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            initReadLaterSidebar();
            setupSidebarSwup();
        });
    } else {
        initReadLaterSidebar();
        setupSidebarSwup();
    }
})();
