import '@testing-library/jest-dom/vitest';

// Memory-hard vault setup can be slow under parallel load; give async UI
// assertions enough time instead of skipping or weakening tests.
import { configure } from '@testing-library/react';
configure({ asyncUtilTimeout: 20_000 });

