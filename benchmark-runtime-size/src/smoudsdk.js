import { sdk } from '@smoud/playable-sdk';
sdk.init((width, height) => console.log(width, height));
sdk.start();
