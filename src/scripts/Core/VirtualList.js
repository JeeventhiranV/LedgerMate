/**
 * LedgerMate – VirtualList.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Zero-dependency, 60fps high-performance DOM windowing component.
 * Supports uniform AND variable-height items via prefix-sum offsets, binary search,
 * post-render height reconciliation, and progressive end-of-list triggers.
 *
 * Usage:
 *   const vl = new LM_VirtualList({
 *     container: document.getElementById('recentList'),
 *     items: displayItems,
 *     itemHeight: 72,
 *     getItemHeight: (item) => item._isDateHeader ? 38 : 74,
 *     overscan: 6,
 *     onEndReached: () => loadMoreTransactions(),
 *     renderItem: (tx, idx) => createTxElement(tx),
 *     emptyMessage: '<div class="tx-empty-msg">No transactions</div>'
 *   });
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  class LM_VirtualList {
    constructor(options = {}) {
      this.container = options.container;
      if (!this.container) {
        throw new Error('[LM_VirtualList] container element is required');
      }

      this.items = Array.isArray(options.items) ? options.items : [];
      this.itemHeight = Number(options.itemHeight) || 72;
      this.getItemHeight = typeof options.getItemHeight === 'function' ? options.getItemHeight : null;
      this.overscan = Number(options.overscan) >= 0 ? Number(options.overscan) : 6;
      this.renderItem = typeof options.renderItem === 'function' ? options.renderItem : (item => String(item));
      this.onScroll = typeof options.onScroll === 'function' ? options.onScroll : null;
      this.onEndReached = typeof options.onEndReached === 'function' ? options.onEndReached : null;
      this.endReachedThreshold = Number(options.endReachedThreshold) >= 0 ? Number(options.endReachedThreshold) : 220;
      this.emptyMessage = options.emptyMessage || '<div class="tx-empty-msg">No items found</div>';

      this._startIndex = -1;
      this._endIndex = -1;
      this._rafId = null;
      this._isDestroyed = false;
      this._endTriggeredForLen = -1;

      this._heights = [];
      this._offsets = [0];
      this._measured = new Uint8Array(0);
      this._rebuildMetrics();

      this._initDOM();
      this._attachEvents();
      this.render();
    }

    _estimateHeight(item, index) {
      if (this.getItemHeight) {
        const h = Number(this.getItemHeight(item, index));
        if (h > 0) return h;
      }
      return this.itemHeight;
    }

    _rebuildMetrics() {
      const n = this.items.length;
      this._heights = new Array(n);
      this._offsets = new Array(n + 1);
      this._measured = typeof Uint8Array !== 'undefined' ? new Uint8Array(n) : new Array(n).fill(0);
      this._offsets[0] = 0;
      for (let i = 0; i < n; i++) {
        const h = this._estimateHeight(this.items[i], i);
        this._heights[i] = h;
        this._offsets[i + 1] = this._offsets[i] + h;
      }
    }

    _recomputeOffsetsFrom(startIdx) {
      const n = this.items.length;
      for (let i = startIdx; i < n; i++) {
        this._offsets[i + 1] = this._offsets[i] + this._heights[i];
      }
    }

    _findStartIndex(scrollTop) {
      const n = this.items.length;
      if (n === 0 || scrollTop <= 0) return 0;
      let lo = 0;
      let hi = n - 1;
      let ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (this._offsets[mid + 1] > scrollTop) {
          ans = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      return ans;
    }

    _findEndIndex(rawStart, bottomOffset) {
      const n = this.items.length;
      let i = rawStart;
      while (i < n && this._offsets[i] < bottomOffset) {
        i++;
      }
      return Math.min(n, i);
    }

    _initDOM() {
      this.container.innerHTML = '';

      this._wrapper = document.createElement('div');
      this._wrapper.className = 'lm-vl-viewport-wrapper';
      this._wrapper.style.position = 'relative';
      this._wrapper.style.width = '100%';
      this._wrapper.style.minHeight = '100%';
      this._wrapper.style.overflowAnchor = 'none';

      this._topSpacer = document.createElement('div');
      this._topSpacer.className = 'lm-vl-spacer-top';
      this._topSpacer.style.width = '100%';
      this._topSpacer.style.height = '0px';
      this._topSpacer.style.overflowAnchor = 'none';

      this._content = document.createElement('div');
      this._content.className = 'lm-vl-rendered-content';
      this._content.style.width = '100%';
      this._content.style.overflowAnchor = 'none';

      this._bottomSpacer = document.createElement('div');
      this._bottomSpacer.className = 'lm-vl-spacer-bottom';
      this._bottomSpacer.style.width = '100%';
      this._bottomSpacer.style.height = '0px';
      this._bottomSpacer.style.overflowAnchor = 'none';

      if (this.container && this.container.style) {
        this.container.style.overflowAnchor = 'none';
        this.container.style.scrollBehavior = 'auto';
      }

      this._wrapper.appendChild(this._topSpacer);
      this._wrapper.appendChild(this._content);
      this._wrapper.appendChild(this._bottomSpacer);
      this.container.appendChild(this._wrapper);
    }

    _attachEvents() {
      this._scrollHandler = () => {
        if (this._isDestroyed) return;
        if (this._rafId) return;

        const run = () => {
          this._rafId = null;
          if (this._isDestroyed) return;
          this.render();
          if (this.onScroll) this.onScroll(this.getScrollStats());
          this._checkEndReached();
        };

        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          this._rafId = window.requestAnimationFrame(run);
        } else {
          run();
        }
      };

      this._scrollTarget = this._computeScrollTarget();
      this._scrollTarget.addEventListener('scroll', this._scrollHandler, { passive: true });
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', this._scrollHandler, { passive: true });
      }
    }

    _computeScrollTarget() {
      if (typeof window === 'undefined') return this.container;
      const inlineOy = this.container.style ? this.container.style.overflowY : '';
      if (inlineOy === 'auto' || inlineOy === 'scroll') {
        return this.container;
      }
      const overflowY = window.getComputedStyle ? window.getComputedStyle(this.container).overflowY : '';
      if (overflowY === 'auto' || overflowY === 'scroll') {
        return this.container;
      }
      return window;
    }

    _getScrollTarget() {
      return this._scrollTarget || this.container;
    }

    _getScrollTop() {
      const target = this._getScrollTarget();
      if (typeof window !== 'undefined' && target === window) {
        return window.scrollY || document.documentElement.scrollTop || 0;
      }
      return this.container.scrollTop || 0;
    }

    _getViewportHeight() {
      const target = this._getScrollTarget();
      if (typeof window !== 'undefined' && target === window) {
        return window.innerHeight || 640;
      }
      return this.container.clientHeight || 560;
    }

    _getContainerTopOffset() {
      if (typeof window === 'undefined' || !this.container.getBoundingClientRect) return 0;
      const rect = this.container.getBoundingClientRect();
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      return rect.top + scrollTop;
    }

    _checkEndReached() {
      if (!this.onEndReached || this.items.length === 0) return;
      if (this._endTriggeredForLen === this.items.length) return;

      const totalHeight = this._offsets[this.items.length] || 0;
      const scrollTop = this._getScrollTop();
      const viewportHeight = this._getViewportHeight();
      const isWindowScroll = (this._getScrollTarget() === window);
      const relTop = isWindowScroll ? Math.max(0, scrollTop - this._getContainerTopOffset()) : scrollTop;

      if (totalHeight > viewportHeight + 20 && relTop > 0 && relTop + viewportHeight >= totalHeight - this.endReachedThreshold) {
        this._endTriggeredForLen = this.items.length;
        this.onEndReached(this.getScrollStats());
      }
    }

    refreshViewport() {
      this._startIndex = -1;
      this._endIndex = -1;
      this.render();
    }

    render() {
      if (this._isDestroyed) return;

      const total = this.items.length;
      if (total === 0) {
        this._topSpacer.style.height = '0px';
        this._bottomSpacer.style.height = '0px';
        if (typeof this.emptyMessage === 'string') {
          this._content.innerHTML = this.emptyMessage;
        } else if (this.emptyMessage && (this.emptyMessage.nodeType || (typeof HTMLElement !== 'undefined' && this.emptyMessage instanceof HTMLElement))) {
          this._content.innerHTML = '';
          this._content.appendChild(this.emptyMessage);
        }
        this._startIndex = -1;
        this._endIndex = -1;
        return;
      }

      const viewportHeight = this._getViewportHeight();
      const scrollTop = this._getScrollTop();
      const isWindowScroll = (this._getScrollTarget() === window);

      let relativeScrollTop = scrollTop;
      if (isWindowScroll) {
        const containerTop = this._getContainerTopOffset();
        relativeScrollTop = Math.max(0, scrollTop - containerTop);
      }

      const rawStart = this._findStartIndex(relativeScrollTop);
      const rawEnd = this._findEndIndex(rawStart, relativeScrollTop + viewportHeight);

      const startIndex = Math.max(0, rawStart - this.overscan);
      const endIndex = Math.min(total, rawEnd + this.overscan);

      if (startIndex === this._startIndex && endIndex === this._endIndex) {
        return;
      }

      this._startIndex = startIndex;
      this._endIndex = endIndex;

      const topHeight = this._offsets[startIndex] || 0;
      const totalHeight = this._offsets[total] || 0;
      const renderedEstimatedHeight = (this._offsets[endIndex] || 0) - topHeight;
      const bottomHeight = Math.max(0, totalHeight - topHeight - renderedEstimatedHeight);

      this._topSpacer.style.height = topHeight + 'px';
      this._bottomSpacer.style.height = bottomHeight + 'px';

      const fragment = document.createDocumentFragment ? document.createDocumentFragment() : null;
      const renderedNodes = [];
      this._content.innerHTML = '';

      for (let i = startIndex; i < endIndex; i++) {
        const item = this.items[i];
        const rendered = this.renderItem(item, i);

        const isNode = rendered && (rendered.nodeType || (typeof HTMLElement !== 'undefined' && rendered instanceof HTMLElement));
        let node = null;
        if (isNode) {
          node = rendered;
        } else if (typeof rendered === 'string') {
          const temp = document.createElement('div');
          temp.innerHTML = rendered.trim();
          node = temp.firstElementChild || temp;
        }
        if (node) {
          renderedNodes.push({ index: i, node });
          if (fragment) fragment.appendChild(node);
          else this._content.appendChild(node);
        }
      }

      if (fragment) {
        this._content.appendChild(fragment);
      }

      // Measure only rows at or below the current viewport start (rawStart)
      // so _topSpacer and scrollTop above viewport never jump mid-scroll.
      if (renderedNodes.length > 0 && typeof window !== 'undefined') {
        let firstChanged = -1;
        for (let k = 0; k < renderedNodes.length; k++) {
          const entry = renderedNodes[k];
          if (entry.index < rawStart) continue;
          const measured = entry.node.offsetHeight || 0;
          if (measured > 0 && Math.abs(measured - this._heights[entry.index]) >= 1) {
            this._heights[entry.index] = measured;
            this._measured[entry.index] = 1;
            if (firstChanged === -1) firstChanged = entry.index;
          } else if (measured > 0) {
            this._measured[entry.index] = 1;
          }
        }
        if (firstChanged !== -1) {
          this._recomputeOffsetsFrom(firstChanged);
          const newTotalHeight = this._offsets[total] || 0;
          const newRenderedH = (this._offsets[endIndex] || 0) - (this._offsets[startIndex] || 0);
          this._bottomSpacer.style.height = Math.max(0, newTotalHeight - (this._offsets[startIndex] || 0) - newRenderedH) + 'px';
        }
      }
    }

    updateItems(newItems = [], options = {}) {
      this.items = Array.isArray(newItems) ? newItems : [];
      this._startIndex = -1;
      this._endIndex = -1;
      this._endTriggeredForLen = -1;
      this._rebuildMetrics();

      if (options.resetScroll && this._getScrollTarget() === this.container) {
        this.container.scrollTop = 0;
      } else if (this._getScrollTarget() === this.container) {
        const maxScroll = Math.max(0, (this._offsets[this.items.length] || 0) - this._getViewportHeight());
        if (this.container.scrollTop > maxScroll) {
          this.container.scrollTop = maxScroll;
        }
      }

      this.render();
    }

    scrollToIndex(index) {
      if (index < 0 || index >= this.items.length) return;
      const targetScroll = this._offsets[index] != null ? this._offsets[index] : index * this.itemHeight;
      const target = this._getScrollTarget();
      if (typeof window !== 'undefined' && target === window) {
        const containerTop = this._getContainerTopOffset();
        window.scrollTo({ top: containerTop + targetScroll, behavior: 'smooth' });
      } else {
        this.container.scrollTo({ top: targetScroll, behavior: 'smooth' });
      }
    }

    getScrollStats() {
      return {
        totalItems: this.items.length,
        startIndex: this._startIndex,
        endIndex: this._endIndex,
        itemHeight: this.itemHeight,
        totalHeight: this._offsets[this.items.length] || 0,
        scrollTop: this._getScrollTop()
      };
    }

    destroy() {
      this._isDestroyed = true;
      if (this._rafId && typeof window !== 'undefined') {
        window.cancelAnimationFrame(this._rafId);
      }
      const target = this._getScrollTarget();
      if (target && this._scrollHandler) {
        target.removeEventListener('scroll', this._scrollHandler);
      }
      if (typeof window !== 'undefined' && this._scrollHandler) {
        window.removeEventListener('resize', this._scrollHandler);
      }
      if (this.container) {
        this.container.innerHTML = '';
      }
    }
  }

  // Browser global
  if (typeof window !== 'undefined') {
    window.LM_VirtualList = LM_VirtualList;
  }

  // Node export
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LM_VirtualList;
  }
})();
