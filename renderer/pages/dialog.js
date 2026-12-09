import dynamic from 'next/dynamic';

export default dynamic(() => import('../client-pages/dialog'), {ssr: false});
