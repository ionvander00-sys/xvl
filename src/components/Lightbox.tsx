import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

/** Full-screen click-to-enlarge viewer for trade chart screenshots. */
export default function Lightbox({ url, onClose }: { url: string | null; onClose: () => void }) {
  return (
    <AnimatePresence>
      {url && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-canvas/90 p-4 backdrop-blur-sm sm:p-8"
          onClick={onClose}
        >
          <button
            onClick={onClose}
            aria-label="Close image"
            className="absolute right-4 top-4 rounded-md border border-edge/50 bg-panel p-2 text-dim hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
          <motion.img
            initial={{ scale: 0.96 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.96 }}
            transition={{ duration: 0.15 }}
            src={url}
            alt="Trade chart screenshot"
            className="max-h-[85vh] max-w-full rounded-md border border-edge/50 object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
