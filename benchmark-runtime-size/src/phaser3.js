import Phaser from 'phaser3';
new Phaser.Game({
  type: Phaser.AUTO,
  width: 320,
  height: 480,
  backgroundColor: '#181820',
  scene: {
    create() {
      this.add.text(20, 50, 'hello', { color: '#ffffff', fontSize: '24px' });
    }
  }
});
