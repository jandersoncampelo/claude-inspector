import { BrowserRouter, Routes, Route } from 'react-router';
import { ConsolePage } from '../pages/console-page';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route index element={<ConsolePage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
